# `@thomasfosterau/effect-codegen-typescript`

TypeScript and JavaScript syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental and not yet functional: it covers TypeScript's lexical layer, types, expressions and statements so far, and the API will change.

Nodes follow the TypeScript compiler's own syntax tree (`ts.SyntaxKind` and the `ts.factory` names), so they map onto what `tsc` parses, and print to a core `Doc`. One tree covers TypeScript and JavaScript.

## Modules

| Module       | What it covers                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| `Identifier` | Bindings, which refuse reserved words; property and member names, which allow them; private `#names` |
| `Literal`    | String, number, bigint, boolean, `null` and regular expression literals, and template literal text   |
| `Comment`    | Line and block comments, JSDoc, and the comments around a node                                       |
| `Ast`        | Types, expressions, statements and binding patterns, as branded `Schema` classes                     |
| `Printer`    | Prints nodes, adding the parentheses precedence needs and breaking long lines as Prettier does       |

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

## Testing

The tests parse everything they print with the TypeScript compiler's parser (the `typescript` package), in-process, so they need no other tools.
