# `@thomasfosterau/effect-codegen-rust`

Rust syntax trees and printers for [effect-codegen](../codegen), modelled on the [`syn`](https://docs.rs/syn) crate.

> [!WARNING]
> This package is highly experimental and not yet functional.

## Modules

| Module    | What it gives                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------- |
| `Ident`   | Rust's identifier rules: keywords, and raw identifiers (`r#type`) for the ones that can be raw |
| `Ast`     | The syntax tree: one node per `syn` type, named as `syn` names it                              |
| `Printer` | Prints nodes to a `Doc` from the core package, with comments as `//`, `/* */` and `///`        |

The tree follows the core package's [node convention](../codegen/README.md#defining-nodes). It models Rust 2024's syntax: printed source parses, but types, lifetimes and name resolution are the compiler's to check. Lifetimes are syntax only.

```ts
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"

const greeting = new Ast.LitStr({ value: new Literal.StringLiteral({ value: 'say "hi"' }), raw: true })
Printer.print(RustPrinter.literal(greeting)) // r#"say "hi""#
```

## Testing

The suites check printed source with `rustfmt` (rustc's parser) and read literals back through `rustc`. CI installs both; locally, those suites skip when the tools are missing.
