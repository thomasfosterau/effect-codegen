# `@thomasfosterau/effect-codegen-wgsl`

[WGSL](https://www.w3.org/TR/WGSL/) (WebGPU Shading Language) syntax trees and printers, built on [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental. Module-scope declarations (structures, functions, entry points, directives) aren't modelled yet.

## Modules

| Module       | What it gives you                                                                              |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `Identifier` | `make` checks a name against WGSL's rules; reserved words are refused, since WGSL can't escape |
| `Ast`        | Types, expressions and function-body statements                                                |
| `Printer`    | `type`, `expression` and `statement`, each turning a node into a `Doc`                         |

Nodes follow the core package's [node convention](../codegen/README.md#defining-nodes): constructors validate their fields, so an out-of-range literal (`2147483648i`), a storage access mode on a `function` pointer or a `switch` without exactly one `default` can't be built, and printing never fails.

WGSL's expression grammar isn't a precedence ladder: shifts and bitwise operators take only unary operands, comparisons don't chain, and `&&`, `||`, `&`, `|` and `^` chain only with themselves. The printer adds exactly the parentheses that requires (`(a & b) | c`, `(x + y) << s`, `(p && q) || r`), and parenthesises ordering comparisons inside argument lists, where `f(a < b, c > d)` would read as a template list.

```ts
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-wgsl/Printer"
import * as Doc from "@thomasfosterau/effect-codegen/Printer"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Result from "effect/Result"

const name = (text: string) => Result.getOrThrow(Identifier.make(text))
const ident = (text: string) => new Ast.Ident({ name: name(text) })

const statement = new Ast.Let({
  name: name("mask"),
  value: new Ast.Binary({
    op: "|",
    left: new Ast.Binary({ op: "&", left: ident("bits"), right: ident("keep") }),
    right: new Ast.IntLiteral({ value: new Literal.IntegerLiteral({ value: 1n }), suffix: "u" })
  })
})

Doc.print(Printer.statement(statement)) // "let mask = (bits & keep) | 1u;"
```

## Testing

The tests validate printed shaders with [naga](https://github.com/gfx-rs/wgpu/tree/trunk/naga): `cargo install naga-cli` (CI pins the version in its workflow). Without it, validation is skipped locally; with `CI` set it is required. Point `NAGA` at the binary if it isn't on your `PATH` or in `~/.cargo/bin`. naga's parser is more lenient than the specification about mixing operators, so the parenthesisation rules are checked by snapshot tests rather than by naga.
