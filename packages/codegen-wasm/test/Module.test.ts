import { describe, expect, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Id from "@thomasfosterau/effect-codegen-wasm/Id"
import * as I from "@thomasfosterau/effect-codegen-wasm/Instruction"
import * as M from "@thomasfosterau/effect-codegen-wasm/Module"
import * as Wat from "@thomasfosterau/effect-codegen-wasm/Printer"
import * as T from "@thomasfosterau/effect-codegen-wasm/Types"
import * as Result from "effect/Result"
import { validate } from "./wat.ts"

const id = (name: string) => Result.getOrElse(Id.make(name), (error) => expect.unreachable(error.message))
const i32 = (value: bigint) => new I.I32Const({ value })
const limits = (min: bigint, max?: bigint) => new T.Limits(max === undefined ? { min } : { min, max })
const sig = (params: ReadonlyArray<T.Param>, results: ReadonlyArray<T.ValueType>) => new T.TypeUse({ params, results })
const print = (fields: ReadonlyArray<M.ModuleField>, options?: Printer.Options) =>
  Printer.print(Wat.print(new M.Module({ fields })), options)

describe("identifiers", () => {
  it("accepts the WAT identifier characters and refuses the rest", () => {
    expect(Result.isSuccess(Id.make("a.b/c:d!#$%&'*+-<=>?@\\^_`|~0"))).toBe(true)
    expect(Result.isSuccess(Id.make("func"))).toBe(true)
    expect(Result.isFailure(Id.make(""))).toBe(true)
    expect(Result.isFailure(Id.make("a b"))).toBe(true)
    expect(Result.isFailure(Id.make("a(b"))).toBe(true)
    expect(Result.isFailure(Id.make('a"b'))).toBe(true)
    expect(Result.isFailure(Id.make("é"))).toBe(true)
  })

  it("refuses numeric indices outside u32", () => {
    expect(() => Id.index(-1)).toThrow("Schema validation failed")
    expect(() => Id.index(1.5)).toThrow("Schema validation failed")
    expect(() => Id.index(2 ** 32)).toThrow("Schema validation failed")
    expect(Id.index(2 ** 32 - 1).value).toBe(2 ** 32 - 1)
  })
})

describe("constants", () => {
  it("bounds integer constants by their width, signed or unsigned", () => {
    expect(() => i32(-(2n ** 31n))).not.toThrow()
    expect(() => i32(2n ** 32n - 1n)).not.toThrow()
    expect(() => i32(2n ** 32n)).toThrow("Schema validation failed")
    expect(() => i32(-(2n ** 31n) - 1n)).toThrow("Schema validation failed")
    expect(() => new I.I64Const({ value: 2n ** 64n })).toThrow("Schema validation failed")
  })

  it("takes only single-precision values for f32", () => {
    expect(() => new I.F32Const({ value: 0.1 })).toThrow("Schema validation failed")
    expect(() => new I.F32Const({ value: Math.fround(0.1) })).not.toThrow()
    expect(() => new I.F32Const({ value: Number.NaN })).not.toThrow()
  })

  it("prints floats so they read back exactly, with the special values spelt out", () => {
    const globals = (
      [
        ["f32", new I.F32Const({ value: Math.fround(0.1) })],
        ["f32", new I.F32Const({ value: Number.POSITIVE_INFINITY })],
        ["f64", new I.F64Const({ value: Number.NEGATIVE_INFINITY })],
        ["f64", new I.F64Const({ value: Number.NaN })],
        ["f64", new I.F64Const({ value: -0 })],
        ["f64", new I.F64Const({ value: 1e21 })],
        ["f64", new I.F64Const({ value: 5e-324 })],
        ["i64", new I.I64Const({ value: 2n ** 64n - 1n })],
        ["i32", i32(-1n)]
      ] as const
    ).map(([type, init]) => new M.Global({ type: new T.GlobalType({ mutable: false, type }), init: [init] }))
    const text = print(globals)
    expect(text).toMatchInlineSnapshot(`
      "(module
        (global f32 (f32.const 0.10000000149011612))
        (global f32 (f32.const inf))
        (global f64 (f64.const -inf))
        (global f64 (f64.const nan))
        (global f64 (f64.const -0.0))
        (global f64 (f64.const 1e+21))
        (global f64 (f64.const 5e-324))
        (global i64 (i64.const 18446744073709551615))
        (global i32 (i32.const -1)))"
    `)
    expect(validate(text)).toBe("valid")
  })
})

describe("module fields", () => {
  const add = id("add")
  const fields: ReadonlyArray<M.ModuleField> = [
    new M.Type({
      id: id("binop"),
      type: new T.FuncType({
        params: [new T.Param({ type: "i32" }), new T.Param({ type: "i32" })],
        results: []
      })
    }),
    new M.Import({
      module: "env",
      name: "log",
      desc: new M.FuncImport({ id: id("log"), type: sig([new T.Param({ id: id("value"), type: "i32" })], []) })
    }),
    new M.Import({
      module: "env",
      name: "base",
      desc: new M.GlobalImport({ id: id("base"), type: new T.GlobalType({ mutable: false, type: "i32" }) })
    }),
    new M.Import({
      module: "env",
      name: "host",
      desc: new M.TableImport({ type: new T.TableType({ limits: limits(0n), element: T.externref }) })
    }),
    new M.Func({
      id: add,
      exports: ["add"],
      type: new T.TypeUse({
        index: id("binop"),
        params: [new T.Param({ id: id("a"), type: "i32" }), new T.Param({ id: id("b"), type: "i32" })],
        results: []
      }),
      locals: [
        new M.Local({ type: "i64" }),
        new M.Local({ type: "f32" }),
        new M.Local({ id: id("tmp"), type: "f64" }),
        new M.Local({ type: T.funcref })
      ],
      body: []
    }),
    new M.Func({ id: id("init"), type: sig([], []), locals: [], body: [] }),
    new M.Table({ id: id("fns"), type: new T.TableType({ limits: limits(2n, 10n), element: T.funcref }) }),
    new M.Memory({ id: id("mem"), exports: ["memory"], type: new T.MemoryType({ limits: limits(1n, 2n) }) }),
    new M.Global({
      id: id("counter"),
      type: new T.GlobalType({ mutable: true, type: "i32" }),
      init: [new I.GlobalGet({ index: id("base") })]
    }),
    new M.Global({
      type: new T.GlobalType({ mutable: false, type: T.funcref }),
      init: [new I.RefFunc({ index: add })]
    }),
    new M.Export({ name: "fns", kind: "table", index: id("fns") }),
    new M.Export({ name: "counter", kind: "global", index: Id.index(1) }),
    new M.Data({
      mode: new M.ActiveData({ offset: [i32(16n)] }),
      data: ['hi "there"\n\u{1F600}', new Uint8Array([0, 0x41, 0x5c, 0x22, 0x7f, 0xff])]
    }),
    new M.Data({ id: id("lazy"), mode: new M.Passive({}), data: ["later"] }),
    new M.Elem({
      mode: new M.ActiveElem({ table: id("fns"), offset: [i32(0n)] }),
      elements: new M.ElemFuncs({ funcs: [add, id("init")] })
    }),
    new M.Elem({
      id: id("refs"),
      mode: new M.Passive({}),
      elements: new M.ElemExprs({
        type: T.funcref,
        items: [[new I.RefFunc({ index: add })], [new I.RefNull({ heap: "func" })]]
      })
    }),
    new M.Elem({ mode: new M.Declarative({}), elements: new M.ElemFuncs({ funcs: [id("init")] }) }),
    new M.Start({ func: id("init") })
  ]

  it("prints every field and validates", (ctx) => {
    const text = print(fields)
    ctx.expect(text).toMatchSnapshot()
    expect(validate(text)).toBe("valid")
  })

  it("breaks a field that doesn't fit across lines, and still validates", (ctx) => {
    const text = print(fields, { width: 40 })
    ctx.expect(text).toMatchSnapshot()
    expect(validate(text)).toBe("valid")
  })

  it("prints an empty module, and a named one", () => {
    expect(print([])).toBe("(module)")
    expect(Printer.print(Wat.print(new M.Module({ id: id("m"), fields: [] })))).toBe("(module $m)")
    expect(Printer.print(Wat.print(new M.Module({ id: id("m"), fields: [new M.Start({ func: Id.index(0) })] })))).toBe(
      "(module $m\n  (start 0))"
    )
  })

  it("uses (offset …) and (item …) only for multi-instruction expressions", () => {
    const text = print([
      new M.Memory({ type: new T.MemoryType({ limits: limits(1n) }) }),
      new M.Data({
        mode: new M.ActiveData({ memory: Id.index(0), offset: [i32(1n), i32(2n)] }),
        data: []
      })
    ])
    expect(text).toContain("(data (memory 0) (offset (i32.const 1) (i32.const 2)))")
  })
})

describe("types", () => {
  it("prints nullable abstract references in short form, and the rest in full", () => {
    const types = [
      T.funcref,
      new T.RefType({ nullable: true, heap: "none" }),
      new T.RefType({ nullable: false, heap: "func" }),
      new T.RefType({ nullable: true, heap: id("t") }),
      new T.RefType({ nullable: false, heap: Id.index(0) })
    ]
    expect(types.map((type) => Printer.print(Wat.valueType(type)))).toEqual([
      "funcref",
      "nullref",
      "(ref func)",
      "(ref null $t)",
      "(ref 0)"
    ])
  })

  it("prints typed function references", () => {
    const text = print([
      new M.Type({ id: id("t"), type: new T.FuncType({ params: [], results: [] }) }),
      new M.Func({
        type: sig(
          [
            new T.Param({ type: new T.RefType({ nullable: true, heap: id("t") }) }),
            new T.Param({ type: new T.RefType({ nullable: false, heap: "func" }) })
          ],
          []
        ),
        locals: [],
        body: []
      })
    ])
    // wabt.js parses `(ref $t)` but not yet `(ref null $t)`.
    expect(text).toContain("(func (param (ref null $t) (ref func)))")
  })

  it("prints 64-bit and shared memories", () => {
    const wide = print([
      new M.Memory({ type: new T.MemoryType({ addressType: "i64", limits: limits(1n, 2n ** 48n) }) })
    ])
    const shared = print([
      new M.Memory({ type: new T.MemoryType({ addressType: "i32", limits: limits(1n, 1n), shared: true }) })
    ])
    expect(wide).toContain("(memory i64 1 281474976710656)")
    expect(shared).toContain("(memory 1 1 shared)")
    expect(validate(wide, { memory64: true })).toBe("valid")
    // wabt.js rejects shared memories whatever features it is given.
  })
})

const commented = (trivia: Trivia.Trivia) =>
  print([new M.Start({ func: Id.index(0), trivia }), new M.Func({ type: sig([], []), locals: [], body: [] })])

describe("comments", () => {
  it("prints leading comments on their own lines and trailing ones after the field", () => {
    const text = commented(
      new Trivia.Trivia({
        leading: [
          new Trivia.DocComment({ text: "Runs first.\n\nThen the rest." }),
          new Trivia.BlockComment({ text: "a (; nested ;) block" })
        ],
        trailing: [new Trivia.LineComment({ text: "the only function" })]
      })
    )
    expect(text).toMatchInlineSnapshot(`
      "(module
        ;; Runs first.
        ;;
        ;; Then the rest.
        (; a (; nested ;) block ;)
        (start 0) ;; the only function
        (func))"
    `)
    expect(validate(text)).toBe("valid")
  })

  it("falls back to line comments when a block comment's delimiters don't balance", () => {
    const text = commented(
      new Trivia.Trivia({
        leading: [
          new Trivia.BlockComment({ text: "closes ;) early" }),
          new Trivia.BlockComment({ text: "opens (; only" })
        ],
        trailing: []
      })
    )
    expect(text).toContain(";; closes ;) early\n  ;; opens (; only\n")
    expect(validate(text)).toBe("valid")
  })
})

describe("README", () => {
  it("prints the usage example as shown", () => {
    const counter = id("counter")
    const module = new M.Module({
      fields: [
        new M.Memory({ exports: ["memory"], type: new T.MemoryType({ limits: new T.Limits({ min: 1n }) }) }),
        new M.Global({
          id: counter,
          exports: ["counter"],
          type: new T.GlobalType({ mutable: true, type: "i32" }),
          init: [new I.I32Const({ value: 0n })]
        })
      ]
    })
    const text = Printer.print(Wat.print(module))
    expect(text).toBe(
      '(module\n  (memory (export "memory") 1)\n  (global $counter (export "counter") (mut i32) (i32.const 0)))'
    )
    expect(validate(text)).toBe("valid")
  })
})
