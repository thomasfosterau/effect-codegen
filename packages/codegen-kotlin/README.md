# `@thomasfosterau/effect-codegen-kotlin`

Kotlin syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental and not yet functional: it covers Kotlin's lexical layer and types so far.

Nodes follow the [Kotlin grammar](https://kotlinlang.org/spec/syntax-and-grammar.html), named after the Kotlin compiler's PSI where practical, and print to a core `Doc`.

## Modules

| Module       | What it covers                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------- |
| `Identifier` | Kotlin's identifier rules: hard keywords and other names plain identifiers can't hold get backticks |
| `Literal`    | String templates (escaped and raw), `Char`, integer, floating-point, boolean and `null` literals    |
| `Comment`    | Line and block comments, KDoc, and the comments around a node                                       |

```ts
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen-kotlin/Literal"

Identifier.make("object") // Success: text is "`object`"
Printer.print(Literal.print(Literal.string("costs $5"))) // "costs \$5"
Printer.print(Literal.print(Literal.integer(255n, { radix: "hexadecimal", suffix: "u" }))) // 0xFFu
```

## Testing

The tests check that printed source parses as Kotlin with [ktfmt](https://github.com/facebook/ktfmt), which needs Java 17 or later. Download `ktfmt-<version>-with-dependencies.jar` from [Maven Central](https://repo1.maven.org/maven2/com/facebook/ktfmt/) (CI pins the version) and set `KTFMT_JAR` to its path; without it those tests are skipped, except in CI, where they fail.
