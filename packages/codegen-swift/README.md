# `@thomasfosterau/effect-codegen-swift`

Swift syntax trees and printers for [effect-codegen](../../README.md), modelled on [SwiftSyntax](https://swiftpackageindex.com/swiftlang/swift-syntax/documentation/swiftsyntax).

> [!WARNING]
> This package is highly experimental and covers identifiers, literals, comments, types, expressions, patterns and statements so far; declarations come next.

## Modules

| Module       | What it holds                                                                    |
| ------------ | -------------------------------------------------------------------------------- |
| `Identifier` | Swift's identifier rules; keywords print in backticks                            |
| `Ast`        | Syntax nodes, named after SwiftSyntax's without the `Syntax` suffix              |
| `Printer`    | Turns nodes and comments into `Doc`s for the core `Printer` to lay out and print |

Nodes follow the [core package's conventions](../codegen/README.md#defining-nodes). String literals choose their own escaping: a raw literal gets as many `#` delimiters as its content needs, and a multi-line literal escapes only what would end it early or what printing would trim.

## Testing

Tests check printed Swift with `swiftc -parse`, and compile and run the string literal round trip and a generated arithmetic program that checks operator precedence. Without `swiftc` on the `PATH` those checks pass without running; set `SWIFT_SYNTAX_CHECK=required` to make a missing compiler fail them, as the Swift CI workflow does. `SWIFTC` names another compiler binary.
