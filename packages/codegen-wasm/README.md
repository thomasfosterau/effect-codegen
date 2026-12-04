# `@thomasfosterau/effect-codegen-wasm`

The WebAssembly text format (WAT) for [`@thomasfosterau/effect-codegen`](../codegen): an AST that follows the [core specification's text format](https://webassembly.github.io/spec/core/text/), and a printer to `Doc`.

> [!WARNING]
> This package is highly experimental. Emitting the binary format (`.wasm` bytes) is out of scope.

## Modules

| Module        | What it holds                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Id`          | `$` identifiers (`Id.make`) and indices, by identifier or number                                                  |
| `Types`       | Value and reference types, function types and type uses, limits, table/memory/global types                        |
| `Instruction` | Numeric, parametric, variable, memory, control and reference instructions, with optional operands                 |
| `Module`      | `module` and its fields: `type`, `import`, `export`, `func`, `table`, `memory`, `global`, `data`, `elem`, `start` |
| `Printer`     | `print(module, { style })` and the printers for its parts, each returning a `Doc`                                 |

## Usage

```ts
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Id from "@thomasfosterau/effect-codegen-wasm/Id"
import * as Instruction from "@thomasfosterau/effect-codegen-wasm/Instruction"
import * as Module from "@thomasfosterau/effect-codegen-wasm/Module"
import * as Wat from "@thomasfosterau/effect-codegen-wasm/Printer"
import * as Types from "@thomasfosterau/effect-codegen-wasm/Types"
import * as Result from "effect/Result"

const counter = Result.getOrThrow(Id.make("counter"))

const module = new Module.Module({
  fields: [
    new Module.Memory({
      exports: ["memory"],
      type: new Types.MemoryType({ limits: new Types.Limits({ min: 1n }) })
    }),
    new Module.Global({
      id: counter,
      exports: ["counter"],
      type: new Types.GlobalType({ mutable: true, type: "i32" }),
      init: [new Instruction.I32Const({ value: 0n })]
    })
  ]
})

Printer.print(Wat.print(module))
// (module
//   (memory (export "memory") 1)
//   (global $counter (export "counter") (mut i32) (i32.const 0)))
```

### Function bodies

An instruction that consumes values can hold the instructions producing them as `operands`. The printer writes them in either of the text format's styles: `flat`, one instruction per line with operands first and `block … end`, or `folded`, as nested S-expressions. Pass `{ style }` to `print`, or set `style` on a `Func` to override it for that function; both styles assemble to the same binary.

```ts
const a = Result.getOrThrow(Id.make("a"))
const b = Result.getOrThrow(Id.make("b"))

const add = new Module.Func({
  exports: ["add"],
  type: new Types.TypeUse({
    params: [new Types.Param({ id: a, type: "i32" }), new Types.Param({ id: b, type: "i32" })],
    results: ["i32"]
  }),
  locals: [],
  body: [
    new Instruction.Numeric({
      op: "i32.add",
      operands: [new Instruction.LocalGet({ index: a }), new Instruction.LocalGet({ index: b })]
    })
  ]
})

Printer.print(Wat.print(new Module.Module({ fields: [add] })))
// (module
//   (func (export "add") (param $a i32) (param $b i32) (result i32)
//     local.get $a
//     local.get $b
//     i32.add))

Printer.print(Wat.print(new Module.Module({ fields: [add] }), { style: "folded" }))
// (module
//   (func (export "add") (param $a i32) (param $b i32) (result i32)
//     (i32.add (local.get $a) (local.get $b))))
```

### Layout

Each form stays on one line when it fits and otherwise puts its parts on their own indented lines. Comments (`Trivia`) print as `;;` line comments, or `(; … ;)` for block comments whose own delimiters balance.

The tests validate printed modules, in both styles, with [wabt](https://github.com/WebAssembly/wabt)'s `wat2wasm`, through its npm build.
