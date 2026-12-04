# `@thomasfosterau/effect-codegen`

Language-agnostic code generation primitives for Effect: documents, pretty-printing and file emission.

> [!WARNING]
> This package is highly experimental and not yet functional.

## Modules

| Module       | What it gives language packages                                                             |
| ------------ | ------------------------------------------------------------------------------------------- |
| `Doc`        | The document algebra printers build                                                         |
| `Printer`    | Lays a `Doc` out and prints it as a string                                                  |
| `Identifier` | Names checked against a language's `Rules` (characters, reserved words, escaping) when made |
| `Literal`    | String, character, integer, float and boolean values, and an `Escaper` to quote them        |
| `Trivia`     | Line, block and doc comments, and a `trivia` field any node can carry                       |
| `Precedence` | `needsParens`: whether a child expression needs parentheses under its parent operator       |
| `Capability` | The capability vocabulary, the `Capabilities` service and the `Unsupported` error           |

## Defining nodes

Every language package defines its AST the same way, so generators and printers read alike across languages:

- **One `Schema.TaggedClass` per node**, tagged with the node's name in the language's reference grammar (Rust follows `syn`). Brand each class (`{ readonly Name: unique symbol }`) so structurally identical nodes from different classes don't type-check as each other. Constructors validate their fields, so an invalid node can't be built.
- **A union of nodes is a `Schema.Union`** with a type alias of the same name. Recursive references go through `Schema.suspend`.
- **Use the shared building blocks** for names (`Identifier.Identifier`), literal values (`Literal.*Literal`) and comments (spread `Trivia.fields` into nodes that can be commented, such as declarations and statements).
- **Model exactly the language.** A construct the language lacks has no node, and nodes carry no capability flags ([ADR 0001](../../docs/adr/0001-language-capabilities.md)).
- **Printers are total**: they turn a node into a `Doc`, match on `_tag` exhaustively (`Match.valueTags`) and have no error channel. Operators come from one precedence table per language, read through `Precedence.needsParens`.

```ts
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Schema from "effect/Schema"

class Name extends Schema.TaggedClass<Name, { readonly Name: unique symbol }>()("Name", {
  id: Identifier.Identifier
}) {}

class Lit extends Schema.TaggedClass<Lit, { readonly Lit: unique symbol }>()("Lit", {
  value: Schema.Union([Literal.IntegerLiteral, Literal.StringLiteral])
}) {}

class Binary extends Schema.TaggedClass<Binary, { readonly Binary: unique symbol }>()("Binary", {
  op: Schema.Literals(["+", "-", "*"]),
  left: Schema.suspend((): Schema.Schema<Expr> => Expr),
  right: Schema.suspend((): Schema.Schema<Expr> => Expr)
}) {}

// Recursive unions need their type spelt out, since it can't be inferred from itself.
type Expr = Name | Lit | Binary
const Expr: Schema.Schema<Expr> = Schema.Union([Name, Lit, Binary])

class Let extends Schema.TaggedClass<Let, { readonly Let: unique symbol }>()("Let", {
  name: Identifier.Identifier,
  value: Expr,
  ...Trivia.fields
}) {}
```

[`test/Node.test.ts`](test/Node.test.ts) builds this AST and prints it with a precedence table.
