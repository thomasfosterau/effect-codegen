# `@thomasfosterau/effect-codegen-wgsl`

[WGSL](https://www.w3.org/TR/WGSL/) (WebGPU Shading Language) syntax trees and printers, built on [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental.

## Modules

| Module        | What it gives you                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `Identifier`  | `make` checks a name against WGSL's rules; reserved words are refused, since WGSL can't escape  |
| `Ast`         | Types, expressions and function-body statements                                                 |
| `Declaration` | Attributes, directives, module-scope declarations and the whole `Module`                        |
| `Printer`     | `type`, `expression`, `statement`, `declaration` and `module`, each turning a node into a `Doc` |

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

A whole shader is a `Declaration.Module`: directives (`enable`, `requires`, `diagnostic`), then structures, functions, module-scope variables, `override`s, `const`s, `alias`es and `const_assert`s. An entry point is a function with a stage attribute. Print it into a source file with the core package's `SourceFile` and `Emitter`:

```ts
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import * as Declaration from "@thomasfosterau/effect-codegen-wgsl/Declaration"
import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-wgsl/Printer"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Result from "effect/Result"

const name = (text: string) => Result.getOrThrow(Identifier.make(text))
const u32 = (value: bigint) => new Ast.IntLiteral({ value: new Literal.IntegerLiteral({ value }), suffix: "u" })
const ident = (text: string) => new Ast.Ident({ name: name(text) })

const shader = new Declaration.Module({
  directives: [],
  declarations: [
    new Declaration.GlobalVar({
      attributes: [
        new Declaration.ValueAttribute({ name: "group", value: u32(0n) }),
        new Declaration.ValueAttribute({ name: "binding", value: u32(0n) })
      ],
      name: name("data"),
      addressSpace: "storage",
      access: "read_write",
      type: new Ast.ArrayType({ element: new Ast.Scalar({ kind: "u32" }) })
    }),
    new Declaration.Fn({
      attributes: [new Declaration.FlagAttribute({ name: "compute" }), new Declaration.WorkgroupSize({ x: u32(64n) })],
      name: name("main"),
      params: [
        new Declaration.Param({
          attributes: [new Declaration.Builtin({ value: "global_invocation_id" })],
          name: name("id"),
          type: new Ast.Vector({ size: 3, component: "u32" })
        })
      ],
      body: [
        new Ast.Assign({
          target: new Ast.Index({
            base: ident("data"),
            index: new Ast.Member({ base: ident("id"), member: name("x") })
          }),
          op: "*=",
          value: u32(2n)
        })
      ]
    })
  ]
})

SourceFile.make({ path: "double.wgsl", content: Printer.module(shader) })
// @group(0u) @binding(0u) var<storage, read_write> data: array<u32>;
//
// @compute @workgroup_size(64u)
// fn main(@builtin(global_invocation_id) id: vec3<u32>) {
//   data[id.x] *= 2u;
// }
```

The tests build a vertex and fragment shader and a compute shader end to end ([`test/Module.test.ts`](test/Module.test.ts)).

## Testing

The tests validate printed shaders with [naga](https://github.com/gfx-rs/wgpu/tree/trunk/naga): `cargo install naga-cli` (CI pins the version in its workflow). Without it, validation is skipped locally; with `CI` set it is required. Point `NAGA` at the binary if it isn't on your `PATH` or in `~/.cargo/bin`. naga's parser is more lenient than the specification about mixing operators, so the parenthesisation rules are checked by snapshot tests rather than by naga.
