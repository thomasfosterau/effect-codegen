# `@thomasfosterau/effect-codegen-swift`

Swift syntax trees and printers for [effect-codegen](../../README.md), modelled on [SwiftSyntax](https://swiftpackageindex.com/swiftlang/swift-syntax/documentation/swiftsyntax).

> [!WARNING]
> This package is highly experimental. It models identifiers, literals, comments, types, expressions, patterns, statements and declarations: printed source parses, but types and name resolution are the compiler's to check.

## Modules

| Module       | What it holds                                                                    |
| ------------ | -------------------------------------------------------------------------------- |
| `Identifier` | Swift's identifier rules; keywords print in backticks                            |
| `Ast`        | Syntax nodes, named after SwiftSyntax's without the `Syntax` suffix              |
| `Printer`    | Turns nodes and comments into `Doc`s for the core `Printer` to lay out and print |
| `Lowering`   | The Swift `Lowerer` for abstract operations, and Swift's capabilities            |

```ts
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-swift/Identifier"
import * as SwiftPrinter from "@thomasfosterau/effect-codegen-swift/Printer"
import * as Result from "effect/Result"

const name = Result.getOrThrow(Identifier.make("Point"))
const field = (n: string) =>
  new Ast.VariableDecl({
    bindingSpecifier: "let",
    bindings: [
      new Ast.PatternBinding({
        pattern: new Ast.IdentifierPattern({ identifier: Result.getOrThrow(Identifier.make(n)) }),
        typeAnnotation: Ast.typeNamed(Result.getOrThrow(Identifier.make("Double")))
      })
    ]
  })

const file = new Ast.SourceFile({
  items: [new Ast.StructDecl({ modifiers: ["public"], name, members: [field("x"), field("y")] })]
})

SourceFile.print(SourceFile.make({ path: "Point.swift", content: SwiftPrinter.sourceFile(file) }))
// public struct Point {
//   let x: Double
//   let y: Double
// }
```

Nodes follow the [core package's conventions](../codegen/README.md#defining-nodes). String literals choose their own escaping: a raw literal gets as many `#` delimiters as its content needs, and a multi-line literal escapes only what would end it early or what printing would trim.

## Testing

Tests check printed Swift with `swiftc -parse`, and compile and run the string literal round trip a generated arithmetic program that checks operator precedence, and a whole source file of declarations. Without `swiftc` on the `PATH` those checks pass without running; set `SWIFT_SYNTAX_CHECK=required` to make a missing compiler fail them, as the Swift CI workflow does. `SWIFTC` names another compiler binary.
