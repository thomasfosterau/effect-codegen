# `@thomasfosterau/effect-codegen-abstract`

Language-neutral abstract operations for [effect-codegen](../../README.md), and the driver that lowers them into each language's AST, as [ADR 0002](../../docs/adr/0002-abstract-operations.md) describes.

> [!WARNING]
> This package is highly experimental. It covers `map`, `filter`, `fold` and `iterate` over sequences; optional and string operations come later.

## Modules

| Module     | What it holds                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| `Type`     | The type vocabulary: scalars, `String`, fixed `Array`, growable `List`, `Optional` and `Function`      |
| `Ast`      | Primitive expressions and statements, the operations, and `typeOf`                                     |
| `Lowerer`  | The interface a language implements: one handler per primitive, and one per operation that may decline |
| `Lowering` | `lower` and `lowerStatements`: names, hoisting, loop fallbacks, and `LoweringError`                    |

A tree refers to outside values only through free variables, which the generator binds to target expressions when it lowers. Each language package exports its `Lowerer` and capabilities from its `Lowering` module:

```ts
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Ast from "@thomasfosterau/effect-codegen-abstract/Ast"
import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import * as Rust from "@thomasfosterau/effect-codegen-rust/Lowering"
import * as Effect from "effect/Effect"

const xs = Ast.variable("xs", Type.array(Type.float32, 4))
const x = Ast.variable("x", Type.float32)
const doubled = Ast.map(xs, Ast.lambda([x], Ast.mul(x, Ast.float(2, Type.float32))))

// Lowered { statements: [], value: xs.map(|x| x * 2.0f32) }, given a Rust expression for `xs`
declare const xsInRust: import("@thomasfosterau/effect-codegen-rust/Ast").Expr
const lowered = Lowering.lower(Rust.lowerer, doubled, { bindings: [[xs, xsInRust]] }).pipe(
  Effect.provideService(Capability.Capabilities, Rust.capabilities)
)
```

When a language's handler declines an operation, the driver lowers the operation's desugaring into loops instead, returning the loop as statements to place before the value. A construct the target's capabilities lack fails the whole lowering with every such gap listed.
