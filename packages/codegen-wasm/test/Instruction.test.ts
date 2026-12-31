import { describe, expect, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Id from "@thomasfosterau/effect-codegen-wasm/Id"
import * as I from "@thomasfosterau/effect-codegen-wasm/Instruction"
import * as M from "@thomasfosterau/effect-codegen-wasm/Module"
import * as Wat from "@thomasfosterau/effect-codegen-wasm/Printer"
import * as T from "@thomasfosterau/effect-codegen-wasm/Types"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { assemble, validate } from "./wat.ts"

const id = (name: string) => Result.getOrElse(Id.make(name), (error) => expect.unreachable(error.message))
const get = (name: string) => new I.LocalGet({ index: id(name) })
const i32 = (value: bigint) => new I.I32Const({ value })
const i64 = (value: bigint) => new I.I64Const({ value })
const op = (name: I.NumericOp, ...operands: ReadonlyArray<I.Instruction>) => new I.Numeric({ op: name, operands })
const param = (name: string, type: T.ValueType) => new T.Param({ id: id(name), type })
const sig = (params: ReadonlyArray<T.Param>, results: ReadonlyArray<T.ValueType>) => new T.TypeUse({ params, results })
const results = (...types: ReadonlyArray<T.ValueType>) => sig([], types)
const module = (fields: ReadonlyArray<M.ModuleField>, style: M.Style) =>
  Printer.print(Wat.print(new M.Module({ fields }), { style }))
const binary = (text: string) => Result.getOrElse(assemble(text), (error) => expect.unreachable(error))

// fac(n) = n < 2 ? 1 : n * fac(n - 1), over i64.
const factorialFields = {
  id: id("fac"),
  exports: ["fac"],
  type: sig([param("n", "i64")], ["i64"]),
  locals: [],
  body: [
    new I.If({
      type: results("i64"),
      operands: [op("i64.lt_u", get("n"), i64(2n))],
      consequent: [i64(1n)],
      alternate: [
        op("i64.mul", get("n"), new I.Call({ func: id("fac"), operands: [op("i64.sub", get("n"), i64(1n))] }))
      ]
    })
  ]
}
const factorial = new M.Func(factorialFields)

// Copies `len` bytes from `src` to `dst`, one at a time.
const copy = new M.Func({
  id: id("copy"),
  exports: ["copy"],
  type: sig([param("dst", "i32"), param("src", "i32"), param("len", "i32")], []),
  locals: [new M.Local({ id: id("i"), type: "i32" })],
  body: [
    new I.Block({
      label: id("done"),
      type: results(),
      body: [
        new I.Loop({
          label: id("next"),
          type: results(),
          body: [
            new I.BrIf({ label: id("done"), operands: [op("i32.ge_u", get("i"), get("len"))] }),
            new I.Store({
              op: "i32.store8",
              operands: [
                op("i32.add", get("dst"), get("i")),
                new I.Load({ op: "i32.load8_u", operands: [op("i32.add", get("src"), get("i"))] })
              ]
            }),
            new I.LocalSet({ index: id("i"), operands: [op("i32.add", get("i"), i32(1n))] }),
            new I.Br({ label: id("next") })
          ]
        })
      ]
    })
  ]
})

const programs: ReadonlyArray<M.ModuleField> = [
  new M.Memory({ exports: ["memory"], type: new T.MemoryType({ limits: new T.Limits({ min: 1n }) }) }),
  new M.Data({ mode: new M.ActiveData({ offset: [i32(0n)] }), data: ["hello"] }),
  factorial,
  copy
]

// What the programs export, checked when the instance is decoded.
const Exports = Schema.Struct({
  fac: Schema.declare((input): input is (n: bigint) => bigint => Predicate.isFunction(input)),
  copy: Schema.declare((input): input is (dst: number, src: number, len: number) => void =>
    Predicate.isFunction(input)
  ),
  memory: Schema.instanceOf(WebAssembly.Memory)
})

describe("end to end", () => {
  it("prints factorial and memory copy in both styles, which assemble to the same binary", (ctx) => {
    const flat = module(programs, "flat")
    const folded = module(programs, "folded")
    ctx.expect(flat).toMatchSnapshot()
    ctx.expect(folded).toMatchSnapshot()
    expect(validate(flat)).toBe("valid")
    expect(validate(folded)).toBe("valid")
    expect(binary(folded)).toEqual(binary(flat))
  })

  it("runs the flat output in Node", async () => {
    const { instance } = await WebAssembly.instantiate(binary(module(programs, "flat")))
    const { fac, copy: copyBytes, memory } = Schema.decodeUnknownSync(Exports)(instance.exports)
    expect(fac(20n)).toBe(2432902008176640000n)
    expect(fac(0n)).toBe(1n)
    copyBytes(16, 0, 5)
    expect(new TextDecoder().decode(new Uint8Array(memory.buffer, 16, 5))).toBe("hello")
  })

  it("lets one function override the module's style", () => {
    const text = module([programs[0], new M.Func({ ...factorialFields, style: "folded" }), copy], "flat")
    expect(text).toContain("(if (result i64)\n      (i64.lt_u")
    expect(text).toContain("      loop $next\n        local.get $i")
    expect(validate(text)).toBe("valid")
  })
})

// Exercises every other instruction, so both styles are checked against wabt.
const misc = new M.Func({
  id: id("misc"),
  type: sig([param("p", "i32")], ["i32"]),
  locals: [],
  body: [
    new I.Nop({}),
    new I.Drop({ operands: [new I.Select({ operands: [i32(1n), i32(2n), get("p")] })] }),
    new I.GlobalSet({ index: id("g"), operands: [new I.LocalTee({ index: id("p"), operands: [i32(5n)] })] }),
    new I.Drop({ operands: [new I.GlobalGet({ index: id("g") })] }),
    new I.Drop({ operands: [new I.MemorySize({})] }),
    new I.Drop({ operands: [new I.MemoryGrow({ operands: [i32(0n)] })] }),
    new I.MemoryFill({ operands: [i32(0n), i32(0n), i32(0n)] }),
    new I.MemoryCopy({ operands: [i32(0n), i32(8n), i32(4n)] }),
    new I.MemoryInit({ data: id("d"), operands: [i32(0n), i32(0n), i32(3n)] }),
    new I.DataDrop({ data: id("d") }),
    new I.Store({
      op: "i64.store",
      offset: 8n,
      align: 8n,
      operands: [i32(0n), new I.Load({ op: "i64.load", offset: 16n, align: 4n, operands: [i32(0n)] })]
    }),
    new I.Drop({ operands: [op("i64.extend_i32_u", get("p"))] }),
    new I.Drop({ operands: [op("f64.promote_f32", new I.F32Const({ value: 1.5 }))] }),
    new I.Drop({ operands: [new I.RefIsNull({ operands: [new I.RefNull({ heap: "func" })] })] }),
    new I.Drop({
      operands: [
        new I.Select({
          types: [T.funcref],
          operands: [new I.RefNull({ heap: "func" }), new I.RefFunc({ index: id("misc") }), get("p")]
        })
      ]
    }),
    new I.Block({
      label: id("outer"),
      type: results(),
      body: [
        new I.Block({
          label: id("inner"),
          type: results(),
          body: [new I.BrTable({ labels: [id("inner"), Id.index(1)], default: id("outer"), operands: [get("p")] })]
        }),
        new I.CallIndirect({ type: new T.TypeUse({ index: id("t"), params: [], results: [] }), operands: [i32(0n)] })
      ]
    }),
    new I.Return({
      operands: [
        new I.If({
          type: results("i32"),
          operands: [get("p")],
          consequent: [i32(1n)],
          alternate: [new I.Unreachable({})]
        })
      ]
    })
  ]
})

const miscModule: ReadonlyArray<M.ModuleField> = [
  new M.Type({ id: id("t"), type: new T.FuncType({ params: [], results: [] }) }),
  new M.Memory({ type: new T.MemoryType({ limits: new T.Limits({ min: 1n }) }) }),
  new M.Table({ type: new T.TableType({ limits: new T.Limits({ min: 1n }), element: T.funcref }) }),
  new M.Global({ id: id("g"), type: new T.GlobalType({ mutable: true, type: "i32" }), init: [i32(0n)] }),
  new M.Data({ id: id("d"), mode: new M.Passive({}), data: ["abc"] }),
  new M.Elem({ mode: new M.Declarative({}), elements: new M.ElemFuncs({ funcs: [id("misc")] }) }),
  misc
]

describe("instructions", () => {
  it("prints every kind of instruction in both styles, which assemble to the same binary", (ctx) => {
    const flat = module(miscModule, "flat")
    const folded = module(miscModule, "folded")
    ctx.expect(flat).toMatchSnapshot()
    ctx.expect(folded).toMatchSnapshot()
    expect(validate(flat)).toBe("valid")
    expect(validate(folded)).toBe("valid")
    expect(binary(folded)).toEqual(binary(flat))
  })

  it("prints a folded instruction on one line when it fits", () => {
    const sum = op("i32.add", get("a"), op("i32.mul", get("b"), i32(2n)))
    expect(Printer.print(Wat.instruction(sum))).toBe("(i32.add (local.get $a) (i32.mul (local.get $b) (i32.const 2)))")
    expect(Printer.print(Wat.instruction(sum), { width: 45 })).toBe(
      "(i32.add\n  (local.get $a)\n  (i32.mul (local.get $b) (i32.const 2)))"
    )
    expect(Printer.print(Wat.instruction(sum, "flat"))).toBe(
      "local.get $a\nlocal.get $b\ni32.const 2\ni32.mul\ni32.add"
    )
  })

  it("prints empty blocks, and if without else", () => {
    const ifOnly = new I.If({ type: results(), operands: [i32(1n)], consequent: [new I.Nop({})], alternate: [] })
    expect(Printer.print(Wat.instruction(ifOnly, "flat"))).toBe("i32.const 1\nif\n  nop\nend")
    expect(Printer.print(Wat.instruction(ifOnly))).toBe("(if\n  (i32.const 1)\n  (then\n    (nop)))")
    const empty = new I.Block({ type: results(), body: [] })
    expect(Printer.print(Wat.instruction(empty, "flat"))).toBe("block\nend")
    expect(Printer.print(Wat.instruction(empty))).toBe("(block)")
  })

  it("names a memory only when one is given", () => {
    const load = new I.Load({ op: "i32.load", memory: id("m"), offset: 4n, operands: [i32(0n)] })
    expect(Printer.print(Wat.instruction(load, "flat"))).toBe("i32.const 0\ni32.load $m offset=4")
    const copyBetween = new I.MemoryCopy({ destination: Id.index(1), source: Id.index(0) })
    expect(Printer.print(Wat.instruction(copyBetween))).toBe("(memory.copy 1 0)")
  })

  it("refuses alignments that aren't powers of two", () => {
    expect(() => new I.Load({ op: "i32.load", align: 3n })).toThrow("Schema validation failed")
    expect(() => new I.Load({ op: "i32.load", align: 0n })).toThrow("Schema validation failed")
    expect(() => new I.Numeric({ op: "i32.nope" })).toThrow("Schema validation failed")
  })
})

describe("README", () => {
  it("prints the function body example as shown", () => {
    const firstIdentifier = id("a")
    const secondIdentifier = id("b")
    const add = new M.Func({
      exports: ["add"],
      type: sig(
        [new T.Param({ id: firstIdentifier, type: "i32" }), new T.Param({ id: secondIdentifier, type: "i32" })],
        ["i32"]
      ),
      locals: [],
      body: [op("i32.add", new I.LocalGet({ index: firstIdentifier }), new I.LocalGet({ index: secondIdentifier }))]
    })
    const flat = module([add], "flat")
    const folded = module([add], "folded")
    expect(flat).toBe(
      '(module\n  (func (export "add") (param $a i32) (param $b i32) (result i32)\n    local.get $a\n    local.get $b\n    i32.add))'
    )
    expect(folded).toBe(
      '(module\n  (func (export "add") (param $a i32) (param $b i32) (result i32)\n    (i32.add (local.get $a) (local.get $b))))'
    )
    expect(validate(folded)).toBe("valid")
  })
})
