// The usage example from the package README, kept here so it stays correct.
import { expect, it } from "@effect/vitest"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as EffectCodegen from "@thomasfosterau/effect-codegen-typescript/EffectCodegen"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Codegen from "effect/Codegen"
import * as Result from "effect/Result"

// README: start
const greet = Result.gen(function* () {
  const name = yield* Identifier.make("name")

  const string = new Ast.KeywordType({ keyword: "string" })
  return new Ast.FunctionDeclaration({
    modifiers: ["export"],
    name: yield* Identifier.make("greet"),
    parameters: [new Ast.Parameter({ name, type: string })],
    type: string,
    body: new Ast.Block({
      statements: [
        new Ast.ReturnStatement({
          expression: new Ast.TemplateExpression({
            head: "Hello, ",
            spans: [new Ast.TemplateSpan({ expression: new Ast.IdentifierReference({ name }), text: "!" })]
          })
        })
      ]
    }),
    trivia: new Trivia.Trivia({ leading: [new Trivia.DocComment({ text: "Says hello." })], trailing: [] })
  })
})

const text = Result.map(greet, (declaration) =>
  SourceFile.print(
    SourceFile.make({
      path: "greet.ts",
      content: TypeScriptPrinter.sourceFile(new Ast.SourceFile({ statements: [declaration] }))
    })
  )
)
// README: end

it("runs the README example", () => {
  expect(text).toEqual(
    Result.succeed(
      "/** Says hello. */\nexport function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n"
    )
  )
})

// README: Codegen start
const SchemaModule = Codegen.importNamespace("effect/Schema", "Schema")

const file = Result.map(Identifier.makeName("String"), (string) => {
  const module = new Codegen.Module()
  const name = module.declare("Name")
  module.define(name, [
    EffectCodegen.statement(
      (resolve) =>
        new Ast.VariableStatement({
          modifiers: ["export"],
          declarationList: new Ast.VariableDeclarationList({
            kind: "const",
            declarations: [
              new Ast.VariableDeclaration({
                name: resolve(name),
                initializer: new Ast.PropertyAccessExpression({
                  expression: new Ast.IdentifierReference({ name: resolve(SchemaModule) }),
                  name: string
                })
              })
            ]
          })
        })
    )
  ])
  return EffectCodegen.toSourceFile(module, { path: "name.ts" })
})
// README: Codegen end

it("runs the README's Codegen example", () => {
  expect(Result.map(file, SourceFile.print)).toEqual(
    Result.succeed('import * as Schema from "effect/Schema"\n\nexport const Name = Schema.String;\n')
  )
})
