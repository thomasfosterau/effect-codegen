# `@thomasfosterau/effect-codegen-kotlin`

Kotlin syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental and not yet functional: it covers Kotlin's syntax, but the API will change.

Nodes follow the [Kotlin grammar](https://kotlinlang.org/spec/syntax-and-grammar.html), named after the Kotlin compiler's PSI where practical, and print to a core `Doc`.

## Modules

| Module       | What it covers                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------- |
| `Identifier` | Kotlin's identifier rules: hard keywords and other names plain identifiers can't hold get backticks |
| `Literal`    | `Char`, integer, floating-point, boolean and `null` literals, and how string text is escaped        |
| `Comment`    | Line and block comments, KDoc, and the comments around a node                                       |
| `Ast`        | Types, expressions, statements, declarations and source files                                       |
| `Printer`    | Prints nodes, adding parentheses only where precedence or the grammar needs them                    |

```ts
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
import * as KotlinPrinter from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Result from "effect/Result"

const id = (text: string) => Result.getOrThrow(Identifier.make(text))
const type = (text: string) =>
  new Ast.UserType({ segments: [new Ast.SimpleUserType({ name: id(text), typeArguments: [] })] })
const call = (callee: string, ...args: ReadonlyArray<Ast.Expression>) =>
  new Ast.CallExpression({
    callee: new Ast.NameReference({ name: id(callee) }),
    typeArguments: [],
    arguments: args.map((expression) => new Ast.ValueArgument({ isSpread: false, expression }))
  })

const file = new Ast.SourceFile({
  packageName: [id("com"), id("example")],
  imports: [
    new Ast.ImportDirective({ path: [id("androidx"), id("compose"), id("material3"), id("Text")], isAllUnder: false })
  ],
  declarations: [
    new Ast.FunctionDeclaration({
      annotations: [new Ast.Annotation({ type: type("Composable") })],
      name: id("Greeting"),
      parameters: [new Ast.Parameter({ name: id("name"), type: type("String") })],
      body: new Ast.Block({
        statements: [
          call(
            "Text",
            new Ast.StringTemplate({
              raw: false,
              entries: [new Ast.SimpleNameStringTemplateEntry({ name: id("name") })]
            })
          )
        ]
      })
    })
  ]
})

Printer.print(KotlinPrinter.sourceFile(file))
// package com.example
//
// import androidx.compose.material3.Text
//
// @Composable
// fun Greeting(name: String) {
//   Text("$name")
// }
```

Lists such as `annotations`, `modifiers` and `parameters` default to empty. Modifiers print in the order Kotlin's coding conventions recommend.

## Testing

The tests check that printed source parses as Kotlin with [ktfmt](https://github.com/facebook/ktfmt), which needs Java 17 or later. Download `ktfmt-<version>-with-dependencies.jar` from [Maven Central](https://repo1.maven.org/maven2/com/facebook/ktfmt/) (CI pins the version) and set `KTFMT_JAR` to its path; without it those tests are skipped, except in CI, where they fail.
