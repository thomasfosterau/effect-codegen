# `@thomasfosterau/effect-codegen-rust`

Rust syntax trees and printers for [effect-codegen](../codegen), modelled on the [`syn`](https://docs.rs/syn) crate.

> [!WARNING]
> This package is highly experimental and not yet functional.

## Modules

| Module     | What it gives                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------- |
| `Ident`    | Rust's identifier rules: keywords, and raw identifiers (`r#type`) for the ones that can be raw  |
| `Ast`      | The syntax tree, from literals to whole files: one node per `syn` type, named as `syn` names it |
| `Printer`  | Prints nodes to a `Doc` from the core package, adding the parentheses Rust's grammar needs      |
| `Lowering` | The Rust `Lowerer` for abstract operations, and Rust's capabilities                             |

The tree follows the core package's [node convention](../codegen/README.md#defining-nodes). It models Rust 2024's syntax: printed source parses, but types, lifetimes and name resolution are the compiler's to check. Lifetimes are syntax only.

```ts
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as Ident from "@thomasfosterau/effect-codegen-rust/Ident"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Result from "effect/Result"

const path = (ident: (typeof Ast.PathSegment.Type)["ident"]) =>
  new Ast.Path({ leadingColon: false, segments: [new Ast.PathSegment({ ident })] })

const greet = Result.gen(function* () {
  const name = yield* Ident.make("name")
  const str = new Ast.TypeReference({
    mutable: false,
    elem: new Ast.TypePath({ path: path(yield* Ident.make("str")) })
  })
  const format = new Ast.Macro({
    path: path(yield* Ident.make("format")),
    delimiter: "paren",
    tokens: '"Hello, {name}!"'
  })
  return new Ast.ItemFn({
    vis: "pub",
    sig: new Ast.Signature({
      ident: yield* Ident.make("greet"),
      inputs: [new Ast.PatType({ pat: new Ast.PatIdent({ ident: name }), ty: str })],
      output: new Ast.TypePath({ path: path(yield* Ident.make("String")) })
    }),
    block: new Ast.Block({ stmts: [new Ast.StmtExpr({ expr: new Ast.ExprMacro({ mac: format }), semi: false })] }),
    trivia: new Trivia.Trivia({ leading: [new Trivia.DocComment({ text: "Says hello." })], trailing: [] })
  })
})

const text = Result.map(greet, (item) =>
  SourceFile.print(SourceFile.make({ path: "greet.rs", content: RustPrinter.file(new Ast.File({ items: [item] })) }), {
    indentWidth: 4
  })
)
```

`text` succeeds with:

```rust
/// Says hello.
pub fn greet(name: &str) -> String {
    format!("Hello, {name}!")
}
```

[`test/Readme.test.ts`](test/Readme.test.ts) runs this example, and [`test/File.test.ts`](test/File.test.ts) builds a larger file that rustc type-checks.

## Testing

The suites check printed source with `rustfmt` (rustc's parser) and read literals back through `rustc`. CI installs both; locally, those suites skip when the tools are missing.
