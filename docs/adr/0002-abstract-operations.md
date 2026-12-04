---
status: proposed
---

# Higher-level abstract operations and their lowering

Generators often want to say _what_ to compute, not how a language spells it: map over a sequence, keep the elements that match, fold them into one value, handle an optional value, build a string. Each language spells these differently, and some can't spell them at all without a fallback: Rust and Kotlin have iterator methods, WGSL has only `for` loops. [ADR 0001](0001-language-capabilities.md) settled that language ASTs are exact, that targets publish capabilities as plain data, and that only the lowering of abstract operations reads them. This record decides what abstract operations are, where they live and how each language lowers them.

**Decision.** Abstract operations are a small, typed, language-neutral expression and statement tree in a new package, `@thomasfosterau/effect-codegen-abstract`. Each language package lowers it with a `Lowerer`: a record with one handler per abstract node, which may return an idiomatic form and otherwise falls back to a shared desugaring into loops. Lowering an expression yields statements to hoist plus a result expression, and fails with every `Unsupported` error it finds, collected.

## Considered options

### Where the abstract nodes live

**A. In core.** One package to install, and the capability vocabulary sits next to its only reader.

- Core grows an expression language, an abstract type system, name supply and desugarings, none of which a generator building a Kotlin AST by hand needs.
- Core's boundary in `.fallowrc.json` stays the only zone, so nothing stops a language package's printer importing abstract nodes.

**B. In a separate package.** `packages/abstract`, depending only on core.

- Core keeps the scope its README gives it: documents, printing and AST building blocks.
- The dependency direction is checkable: `codegen` ← `abstract` ← each language's lowering module, and `.fallowrc.json` can forbid printers from importing it.
- One more package to version, though nothing publishes yet.

**Chosen: B.** The capability vocabulary and the `Unsupported` error stay in core, as ADR 0001 says, so a language package can publish its `Target` and capabilities without depending on the abstract package.

### How a language defines its lowering

**C. One function per language, written freely.** `Rust.lower(expr)` matches on the abstract tree however it likes.

- No shared shape, so fallbacks, name supply and hoisting get re-implemented per language, and a new abstract operation compiles fine while every language silently lacks it.

**D. An Effect service per language behind one shared tag.** Generic generator code asks for `Lowering` and gets whichever language is provided.

- The result must be a language-neutral type, which ADR 0001 rejected: a Rust expression and a Swift expression have no common type worth having. Generators that target several languages already build each language's surrounding AST separately.

**E. A `Lowerer` record checked by the type system, run by a shared driver.** The abstract package defines `Lowerer<Stmt, Expr, Type>`, an interface with one handler per abstract node tag plus a handler for types. Each language package exports a `Lowerer` for its own AST. The shared driver walks the tree, supplies names, hoists statements and collects errors, calling handlers for the language-specific parts.

- Adding an abstract operation fails to type-check in every language until each one handles it, even if only to fall back or fail.
- Handlers receive the abstract node, not just lowered children, so a Rust handler for `map` can see that its source is a `filter` and fuse them into one iterator chain.
- Lowering stays a plain value, testable with a hand-written capability record.

**Chosen: E.**

### What happens when an operation can't be lowered

ADR 0001 left open whether lowering stops at the first `Unsupported` or collects them all. **Lowering collects them all**: a generator moving to a new target wants the whole list of gaps at once, and lowering is a pure tree walk with no side effects to unwind. `lower` fails with `LoweringError { failures: NonEmptyReadonlyArray<Unsupported> }`.

## How it works

Names are indicative; the implementing issues settle the exact API against the installed `effect` package. Abstract nodes follow the core node convention: `Schema` tagged classes.

### The abstract tree

- **Types.** A small vocabulary every lowering maps to its own types: `Bool`, `Int32`, `UInt32`, `Int64`, `Float32`, `Float64`, `String`, `Array(element, length)` (fixed length), `List(element)` (growable), `Optional(element)` and `Function(parameters, result)`. Every abstract expression has a type, which loop fallbacks need (WGSL must declare `array<f32, 4>`) and which ownership-aware lowerings need (Rust copies `Copy` elements and borrows the rest).
- **Primitives.** `Variable` (a binder with a name hint, never a final name), `Literal` (core's literals), `Lambda`, `Call`, `Index`, unary and binary arithmetic, comparison and logic, `Conditional`; and the statements `Let`, `Var`, `Assign`, `ForEach`, `ForRange`, `If`, `Append` and `Expression`.
- **Operations.** `Map`, `Filter`, `Fold` and `Iterate` (`ForEach` with a lambda body) over a sequence; `MapOptional` and `UnwrapOr` over an optional; `BuildString` from literal parts and interpolated values.
- **Inputs.** A tree is language-neutral: it refers to outside values only through free `Variable`s. The generator binds each free variable to an expression of the target language when it lowers, so one tree lowers to every target.

```ts
const xs = Abstract.variable("xs", Type.array(Type.float32, 4))
const x = Abstract.variable("x", Type.float32)
const doubled = Abstract.map(xs, Abstract.lambda([x], Abstract.mul(x, Abstract.float(2))))
```

### Lowering

```ts
interface Lowered<Stmt, Expr> {
  readonly statements: ReadonlyArray<Stmt> // run before the use site, in order
  readonly value: Expr
}

const lower: <Stmt, Expr, Type>(
  lowerer: Lowerer<Stmt, Expr, Type>,
  expr: Abstract.Expr,
  bindings: Bindings<Expr>, // free variable → target expression
) => Effect<Lowered<Stmt, Expr>, LoweringError, Capability.Capabilities>
```

- **Two tiers.** A `Lowerer` must lower every primitive; most are direct and total in every language. For each operation it may also return an idiomatic form, chosen by reading capabilities. When a handler declines (`Option.none()`), the driver lowers the operation's **desugaring**: a definition in the abstract package of each operation in primitives, for example `Map` as a `Var` of the result type, a `ForRange` or `ForEach`, and an `Assign` or `Append`. `Unsupported` comes from a primitive the target lacks, such as `Append` without `growableSequences`, or from a handler that knows no fallback, such as `BuildString` without `strings`. So the fallback chain is: idiomatic form, then loops, then `Unsupported`.
- **Hoisting.** A fallback produces statements (the loop) and a value (the variable it filled). The driver returns them as `Lowered`, and the generator places the statements before the statement that uses the value. To keep evaluation order, when an operand hoists statements the driver first binds earlier operands that may have effects (any `Call`) to temporaries. Operands under `&&`, `||` or `Conditional` that hoist are lowered to an `If` instead, so short-circuiting still holds.
- **Names.** Lowering runs with a fresh-name supply scoped to the call. Each `Variable` gets a name from its hint, made with the language's `Identifier` rules and renamed when it would capture or shadow a bound or reserved name. Generators pass the names already in scope at the use site with the bindings.
- **Semantics.** Operations are eager and their results are materialised (Rust collects, Kotlin uses `Iterable` methods, not `Sequence`), so every lowering and every fallback computes the same values in the same order. Lazy pipelines are a later operation, not a lowering choice.
- **Capabilities.** Abstract operations need these keys in core's vocabulary, in addition to ADR 0001's: `growableSequences` (a resizable list type), `optionals` and `stringInterpolation` (without it, `BuildString` falls back to concatenation). A handler reads only capabilities, never the `Target`.

## Worked examples

The abstract `doubled` above, `map` over `Array(Float32, 4)` with `x * 2`:

| Target | Handler                                            | Lowered value                             | Hoisted statements |
| ------ | -------------------------------------------------- | ----------------------------------------- | ------------------ |
| Rust   | Idiomatic: `[T; N]::map`                           | `xs.map(\|x\| x * 2.0)`                   | None               |
| Swift  | Idiomatic: `Sequence.map`                          | `xs.map { x in x * 2.0 }`                 | None               |
| Kotlin | Idiomatic: `FloatArray.map`, back to a fixed array | `xs.map { x -> x * 2.0f }.toFloatArray()` | None               |
| WGSL   | Declines (`closures` missing): desugaring          | `ys`                                      | The loop below     |

```wgsl
var ys: array<f32, 4>;
for (var i: u32 = 0u; i < 4u; i++) {
  let x = xs[i];
  ys[i] = x * 2.0;
}
```

Each type lowering decides the spelling: `Array(Float32, 4)` is `[f32; 4]` in Rust, `[Float]` in Swift (whose arrays don't carry a length), `FloatArray` in Kotlin and `array<f32, 4>` in WGSL. The names `ys` and `i` come from the name supply; `x` keeps its hint.

`fold` with `0` and `acc + x` over the same input:

| Target | Lowering                                                                                            |
| ------ | --------------------------------------------------------------------------------------------------- |
| Rust   | `xs.iter().fold(0.0, \|acc, x\| acc + x)`                                                           |
| Swift  | `xs.reduce(0.0) { acc, x in acc + x }`                                                              |
| Kotlin | `xs.fold(0.0f) { acc, x -> acc + x }`                                                               |
| WGSL   | `var acc: f32 = 0.0;` then `for (var i: u32 = 0u; i < 4u; i++) { acc = acc + xs[i]; }`, value `acc` |

The remaining operations, briefly:

| Operation                     | Rust                                                              | Swift                        | Kotlin                        | WGSL                                              |
| ----------------------------- | ----------------------------------------------------------------- | ---------------------------- | ----------------------------- | ------------------------------------------------- |
| `filter` (`x > 0`) → `List`   | `xs.iter().copied().filter(\|&x\| x > 0.0).collect::<Vec<f32>>()` | `xs.filter { x in x > 0.0 }` | `xs.filter { x -> x > 0.0f }` | `Unsupported { capability: "growableSequences" }` |
| `mapOptional` (`x + 1`)       | `o.map(\|x\| x + 1)`                                              | `o.map { x in x + 1 }`       | `o?.let { x -> x + 1 }`       | `Unsupported { capability: "optionals" }`         |
| `buildString` (`"n = "`, `n`) | `format!("n = {}", n)`                                            | `"n = \(n)"`                 | `"n = ${n}"`                  | `Unsupported { capability: "strings" }`           |

A Rust or Swift target never needs the loop fallback for these operations, but it still has one: the driver uses it whenever a handler declines, and the implementing issue tests it by lowering with a handler that always declines.

## Consequences

- **Core** adds the capability vocabulary (with the keys above), a `Capabilities` service and the `Unsupported` error, as ADR 0001 planned; it gains no abstract nodes.
- **The abstract package** owns the tree, the type vocabulary, the `Lowerer` interface, the driver, the desugarings, the name supply and `LoweringError`. It depends only on core.
- **Language packages** each add a `Lowering` module exporting their `Lowerer`. `.fallowrc.json` lets that module, and only that module, import the abstract package; printers and ASTs still import only core.
- **Adding an operation** means adding its node and its desugaring in the abstract package, then a handler in every language, which may simply decline.
- **Generators** decide where hoisted statements go. A generator lowering into an expression-only position, such as a Kotlin default argument, must lift the use into a statement position itself or use a target where the handler doesn't hoist.
- **Not covered:** laziness and stream fusion beyond what a handler does locally, user-defined operations, and WebAssembly, which follows once its AST exists.
