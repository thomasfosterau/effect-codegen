# `@thomasfosterau/effect-codegen-typescript`

TypeScript and JavaScript syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental: the API will change.

Nodes follow the TypeScript compiler's own syntax tree (`ts.SyntaxKind` and the `ts.factory` names), so they map onto what `tsc` parses, and print to a core `Doc`. One tree covers TypeScript and JavaScript, with JSX for `.tsx` and `.jsx` files.

## Modules

| Module          | What it covers                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `Identifier`    | Bindings, which refuse reserved words; property and member names, which allow them; private `#names` |
| `Literal`       | String, number, bigint, boolean, `null` and regular expression literals, and template literal text   |
| `Comment`       | Line and block comments, JSDoc, and the comments around a node                                       |
| `Ast`           | Types, expressions, statements, declarations, imports and exports, JSX, and source files             |
| `Printer`       | Prints nodes, adding the parentheses precedence needs and breaking long lines as Prettier does       |
| `Lowering`      | Lowers the abstract package's operations to array methods, or to loops where those don't fit         |
| `EffectCodegen` | Interop with Effect's `Codegen` module: nodes as its fragments, its modules as source files          |

Build a tree and print it as a file:

```ts
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Result from "effect/Result"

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
// Success:
// /** Says hello. */
// export function greet(name: string): string {
//   return `Hello, ${name}!`;
// }
```

Names and literals check and print on their own too:

```ts
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen-typescript/Literal"

Identifier.make("class") // Failure: a reserved word can't be bound
Identifier.makeName("class") // Success: `o.class` is a valid member name

Printer.print(Literal.print(Literal.string("it's   here", { quote: "single" })))
// 'it\'s   here'
Printer.print(Literal.print(Literal.number(255, { radix: "hexadecimal" })))
// 0xFF
```

## Effect's `Codegen` module

Effect's own [`Codegen`](https://effect.website/docs/v4/api/effect/Codegen) module builds TypeScript modules from text fragments: it allocates declaration names, resolves and prints imports, orders declarations by their dependencies, and generates code for schemas. `EffectCodegen` lets the two work together. Its `expression`, `type`, `statement` and `statements` print a node as a `Codegen` fragment; given a function, they pass it a `resolve` that turns a `Codegen` binding into the identifier the module chose, so the node's names and imports stay in step with the module. `toSourceFile` turns a finished module into a source file for `Emitter.emit`.

```ts
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as EffectCodegen from "@thomasfosterau/effect-codegen-typescript/EffectCodegen"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as Codegen from "effect/Codegen"
import * as Result from "effect/Result"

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
// Success:
// import * as Schema from "effect/Schema"
//
// export const Name = Schema.String;
```

A fragment is laid out from column zero, so wrap it in `Codegen.indent` inside an indented block. The package needs `effect` 4.1.5 or later, which added `Codegen`.

## Testing

The tests parse everything they print with the TypeScript compiler's parser (the `typescript` package), in-process, so they need no other tools. An end-to-end test also type-checks a small generated program in strict mode.
