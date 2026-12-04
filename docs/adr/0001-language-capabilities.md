---
status: proposed
---

# Language capabilities and limitations

Languages differ in what they can express: WGSL has no recursion or strings, Kotlin has no union types, WebAssembly before 3.0 has no structured types. We need one way for a language package to say what it can and can't express, and one answer for what happens when generated code asks for something unsupported.

**Decision.** Each language AST models exactly its own language, so an unsupported construct can't be built and printers never fail. What a _target_ supports (a language plus its version and enabled features) is plain data that language packages publish. Only the lowering of higher-level abstract operations consults it: lowering picks a fallback where one exists and otherwise fails with a typed `Unsupported` error, before anything is printed.

## Examples

What the five planned languages can't express directly, and what a generator can do instead.

| Capability           | Rust                      | Swift                             | Kotlin                                                             | WGSL                                                  | WASM (WAT)                                         |
| -------------------- | ------------------------- | --------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------- | -------------------------------------------------- |
| Untagged union types | No: tagged `enum`         | No: `enum` with associated values | No: sealed hierarchy (proposed rich errors cover error types only) | No                                                    | No                                                 |
| Tagged sum types     | `enum`                    | `enum`                            | `sealed` classes                                                   | No: struct with a tag field                           | No: emulate with GC subtyping and `ref.test` (3.0) |
| Strings              | Yes                       | Yes                               | Yes                                                                | No string type                                        | No: bytes in linear memory or GC arrays            |
| Recursion            | Yes                       | Yes                               | Yes                                                                | Forbidden: the call graph must be acyclic             | Yes                                                |
| Closures             | Yes                       | Yes                               | Yes                                                                | No                                                    | No: `funcref` tables plus an environment           |
| Struct types         | Yes                       | Yes                               | Yes                                                                | Yes                                                   | Only with GC (3.0)                                 |
| Exceptions           | No: `Result` and `panic!` | `throws`, typed since Swift 6     | Unchecked exceptions                                               | No                                                    | Only with exception handling (3.0)                 |
| 64-bit integers      | Yes                       | Yes                               | Yes                                                                | No: `i32`, `u32`, `f32`, and `f16` with `enable f16;` | Yes                                                |
| User generics        | Yes                       | Yes                               | Yes                                                                | No                                                    | No                                                 |
| Null                 | No: `Option`              | `Optional`                        | Nullable types                                                     | No                                                    | Nullable references                                |

Three things this table shows drive the design:

1. **Most gaps are syntactic, and an exact AST already encodes them.** A Kotlin AST with no union node can't hold a union; a WGSL AST with no string literal can't hold a string.
2. **Some gaps depend on the target, not just the language.** WASM structs, exceptions and tail calls depend on which features the module targets; WGSL `f16` depends on an `enable` directive; Swift typed throws depend on the language version; Kotlin's rich errors, if they ship, will depend on the compiler version. Capabilities must be computed from a target configuration, not fixed per language.
3. **Some gaps are whole-program properties.** WGSL forbids recursion, which no single node shows: only the call graph does. Neither types nor a per-node check can catch it.

## Considered options

### A. Type-level capability flags

Shared or abstract nodes carry a phantom type parameter listing the capabilities they need (`Expr<"strings" | "closures">`), and each language's lowering accepts only nodes whose requirements it covers.

- Errors appear in the editor, before anything runs.
- The parameter spreads to every node, builder and helper, and TypeScript's errors for unmet constraints are hard to read.
- Target-dependent capabilities (point 2) are runtime configuration, so they'd need literal-typed target objects everywhere to stay checkable.
- Whole-program properties (point 3) can't be expressed at all.

Rejected as the primary mechanism. It could be added later on a few high-value capabilities without changing the rest of this decision.

### B. A runtime `Capabilities` service over one shared AST

A single universal AST holds every construct any language has; each printer asks a `Capabilities` service whether a node is allowed and rejects it if not.

- One AST to learn, and generators are written once.
- Each language AST stops matching its reference grammar (for Rust, the `syn` model in the Rust issue), and the universal AST grows with every language added.
- Every printer becomes partial and must reject nodes its language lacks.

Rejected. The _data_ half of this option survives: capabilities as plain data computed from a target.

### C. Separate node sets per language

Each language package defines its own AST from the core building blocks, modelling exactly what the language can express.

- Unsupported constructs can't be built, and printers are total.
- Matches how the language issues are already scoped (Rust follows `syn`, WGSL and WAT follow their specifications).
- Says nothing about target features or abstract operations on its own.

**Chosen** for language ASTs, and combined with D's typed error moved earlier, to lowering.

### D. A typed error at print time

Printers return `Effect<Doc, Unsupported>` and fail on constructs the target can't print.

- Simple to add to any printer.
- Fails too late: by print time the generator can no longer choose a fallback, such as a `for` loop instead of an iterator.
- Mixes semantic checks into layout, and makes every printer effectful for the sake of a few languages.

Rejected at print time. The typed error itself is kept, at lowering.

## How it works

Names below are indicative; the implementing issues settle the exact API against the installed `effect` package.

- **Language ASTs** model the newest supported version of their language, including feature-gated constructs (WASM GC types, WGSL `f16`). Printers turn any AST that type-checks into a `Doc` and have no error channel. Identifier and literal validity are checked when those values are constructed, as the core building blocks issue describes.
- **Targets** are per-language `Schema` data: for example `{ edition: "2024" }` for Rust, `{ features: ["gc", "exceptions"] }` for WASM, `{ enable: ["f16"] }` for WGSL, `{ languageVersion: "2.2" }` for Kotlin.
- **Capabilities** are plain data a language package derives from a target: a record keyed by a capability vocabulary defined in core (`recursion`, `strings`, `closures`, `structTypes`, `taggedUnions`, `untaggedUnions`, `exceptions`, `int64`, `float16`, `generics`, and so on). Core grows the vocabulary as abstract operations need it; a language never invents keys of its own, so lowering code can rely on them across languages.
- **Lowering** of abstract operations is an Effect that reads the target's capabilities from context. Where a capability is missing it chooses a fallback, and where none exists it fails with a `Schema`-defined tagged error, `Unsupported { language, capability, reason }`. Whether lowering stops at the first error or collects them all is left to the abstract operations design.
- **Whole-program checks** such as WGSL's acyclic call graph live in an optional per-language validation pass that returns the same `Unsupported` error. Tests still run printed output through the real tools (`rustc`, `swiftc`, `kotlinc`, naga or Tint, `wasm-tools`), which stay the source of truth.

A worked example: an abstract `map` over a sequence.

| Target                    | Lowering                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Rust                      | `xs.iter().map(\|x\| …).collect()`                                                                                 |
| Swift, Kotlin             | `xs.map { … }`                                                                                                     |
| WGSL (`closures` missing) | Fallback: a `for` loop writing into a fixed-size array                                                             |
| WASM (`closures` missing) | Fallback: a `loop` block over linear memory, or `Unsupported` if the element type needs GC and the target lacks it |

Building a string from parts lowers to `format!`, interpolation or templates in Rust, Swift and Kotlin, and fails with `Unsupported { language: "wgsl", capability: "strings" }` for WGSL.

## Consequences

- **Core building blocks** stay capability-free: identifiers, literals, trivia and precedence don't need a capability parameter. Core adds the capability vocabulary and the `Unsupported` error.
- **Language packages** each export a `Target` schema and a function from target to capabilities, alongside their AST and printer. Adding a language never changes another language's AST.
- **Abstract operations** take the capability record as their only view of the target, which keeps lowering testable with hand-written records and leaves fallbacks to each operation.
- **Generators that build language ASTs directly** get no capability checks beyond what the AST types enforce and the optional validation pass. That is deliberate: someone writing a Kotlin AST by hand already knows they're writing Kotlin.
