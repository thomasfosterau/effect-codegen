# `@thomasfosterau/effect-codegen-kotlin`

Kotlin syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental and not yet functional: it covers Kotlin's lexical layer, types, expressions and statements so far.

Nodes follow the [Kotlin grammar](https://kotlinlang.org/spec/syntax-and-grammar.html), named after the Kotlin compiler's PSI where practical, and print to a core `Doc`.

## Modules

| Module       | What it covers                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------- |
| `Identifier` | Kotlin's identifier rules: hard keywords and other names plain identifiers can't hold get backticks |
| `Literal`    | `Char`, integer, floating-point, boolean and `null` literals, and how string text is escaped        |
| `Comment`    | Line and block comments, KDoc, and the comments around a node                                       |
| `Ast`        | Types, expressions (string templates included) and statements                                       |
| `Printer`    | Prints nodes, adding parentheses only where precedence or the grammar needs them                    |

```ts
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
import * as KotlinPrinter from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Result from "effect/Result"

const name = (text: string) => new Ast.NameReference({ name: Result.getOrThrow(Identifier.make(text)) })

// (a + b) * c
const product = new Ast.BinaryExpression({
  left: new Ast.BinaryExpression({ left: name("a"), operator: "+", right: name("b") }),
  operator: "*",
  right: name("c")
})

Printer.print(KotlinPrinter.expression(product)) // "(a + b) * c"
Printer.print(KotlinPrinter.expression(Ast.string("costs $5"))) // "\"costs \\$5\""
```

## Testing

The tests check that printed source parses as Kotlin with [ktfmt](https://github.com/facebook/ktfmt), which needs Java 17 or later. Download `ktfmt-<version>-with-dependencies.jar` from [Maven Central](https://repo1.maven.org/maven2/com/facebook/ktfmt/) (CI pins the version) and set `KTFMT_JAR` to its path; without it those tests are skipped, except in CI, where they fail.
