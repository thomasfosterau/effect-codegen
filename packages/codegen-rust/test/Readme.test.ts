// The usage example from the package README, kept here so it stays correct.
import { expect, it } from "@effect/vitest"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as Ident from "@thomasfosterau/effect-codegen-rust/Ident"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Result from "effect/Result"

// README: start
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
// README: end

it("runs the README example", () => {
  expect(text).toEqual(
    Result.succeed('/// Says hello.\npub fn greet(name: &str) -> String {\n    format!("Hello, {name}!")\n}\n')
  )
})
