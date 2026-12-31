/**
 * Prints modules as WebAssembly text: S-expressions that stay on one line
 * when they fit and otherwise put each part on its own indented line.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import type * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import type * as Id from "./Id.ts"
import type * as Instruction from "./Instruction.ts"
import type * as Module from "./Module.ts"
import * as text from "./internal/text.ts"
import type * as Types from "./Types.ts"

// `(head inline… items…)`: when the form breaks, the head and its inline parts (a
// field's identifier, an import's names) stay on the first line and each item
// moves to its own indented line.
const opening = (head: string, inline: ReadonlyArray<Doc.Doc>, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(
    Doc.text(`(${head}`),
    ...Array.map(inline, (part) => Doc.concat(Doc.text(" "), part)),
    Doc.indent(Doc.concat(...Array.map(items, (item) => Doc.concat(Doc.line, item))))
  )

const form = (head: string, inline: ReadonlyArray<Doc.Doc>, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.group(Doc.concat(opening(head, inline, items), Doc.text(")")))

const sexpr = (head: string, items: ReadonlyArray<Doc.Doc>): Doc.Doc => form(head, [], items)

// Optional fields are `optionalKey`s, which callers lift with `Option.fromUndefinedOr`.
const optional = <A>(value: Option.Option<A>, transform: (a: A) => Doc.Doc): ReadonlyArray<Doc.Doc> =>
  Option.toArray(Option.map(value, transform))

const identifier = (id: Identifier.Identifier): Doc.Doc => Doc.text(`$${id.text}`)

const idOf = (node: { readonly id?: Identifier.Identifier }): ReadonlyArray<Doc.Doc> =>
  optional(Option.fromUndefinedOr(node.id), identifier)

const indexText = (idx: Id.Index): string => (idx instanceof Identifier.Identifier ? `$${idx.text}` : String(idx.value))

const index = (idx: Id.Index): Doc.Doc => Doc.text(indexText(idx))

const string = (value: string): Doc.Doc => Doc.text(text.string(value))

// Nullable abstract reference types have a short form, such as `funcref`.
const shortRefTypes: Record<Types.AbstractHeapType, string> = {
  func: "funcref",
  extern: "externref",
  any: "anyref",
  eq: "eqref",
  i31: "i31ref",
  struct: "structref",
  array: "arrayref",
  none: "nullref",
  nofunc: "nullfuncref",
  noextern: "nullexternref",
  exn: "exnref",
  noexn: "nullexnref"
}

const heapTypeText = (heap: Types.HeapType): string => (Predicate.isString(heap) ? heap : indexText(heap))

const refType = (type: Types.RefType): Doc.Doc =>
  type.nullable && Predicate.isString(type.heap)
    ? Doc.text(shortRefTypes[type.heap])
    : sexpr("ref", [...(type.nullable ? [Doc.text("null")] : []), Doc.text(heapTypeText(type.heap))])

/**
 * Prints a value type, such as `i32`, `funcref` or `(ref $t)`.
 *
 * @since 0.0.0
 * @category printing
 */
export const valueType = (type: Types.ValueType): Doc.Doc => (Predicate.isString(type) ? Doc.text(type) : refType(type))

// Runs of unnamed declarations share one `(param …)` or `(local …)`; named ones stand alone.
interface Run {
  readonly named: boolean
  readonly items: ReadonlyArray<Doc.Doc>
}

const declarations = (
  keyword: string,
  decls: ReadonlyArray<{ readonly id?: Identifier.Identifier; readonly type: Types.ValueType }>
): ReadonlyArray<Doc.Doc> => {
  const runs = Array.reduce(decls, Array.empty<Run>(), (acc, decl): ReadonlyArray<Run> => {
    if (decl.id !== undefined)
      return Array.append(acc, { named: true, items: [identifier(decl.id), valueType(decl.type)] })
    return Option.match(
      Option.filter(Array.last(acc), (run) => !run.named),
      {
        onNone: () => Array.append(acc, { named: false, items: [valueType(decl.type)] }),
        onSome: (run) =>
          Array.append(Array.dropRight(acc, 1), { named: false, items: Array.append(run.items, valueType(decl.type)) })
      }
    )
  })
  return Array.map(runs, (run) => sexpr(keyword, run.items))
}

const signature = (
  params: ReadonlyArray<Types.Param>,
  results: ReadonlyArray<Types.ValueType>
): ReadonlyArray<Doc.Doc> => [
  ...declarations("param", params),
  ...(Array.isReadonlyArrayNonEmpty(results) ? [sexpr("result", Array.map(results, valueType))] : [])
]

const funcType = (type: Types.FuncType): Doc.Doc => sexpr("func", signature(type.params, type.results))

const typeUse = (use: Types.TypeUse): ReadonlyArray<Doc.Doc> => [
  ...optional(Option.fromUndefinedOr(use.index), (idx) => sexpr("type", [index(idx)])),
  ...signature(use.params, use.results)
]

const addressType = (type: { readonly addressType?: Types.AddressType }): ReadonlyArray<Doc.Doc> =>
  type.addressType === "i64" ? [Doc.text("i64")] : []

const limits = (item: Types.Limits): ReadonlyArray<Doc.Doc> => [
  Doc.text(Literal.integerText(item.min)),
  ...optional(Option.fromUndefinedOr(item.max), (max) => Doc.text(Literal.integerText(max)))
]

const tableType = (type: Types.TableType): ReadonlyArray<Doc.Doc> => [
  ...addressType(type),
  ...limits(type.limits),
  refType(type.element)
]

const memoryType = (type: Types.MemoryType): ReadonlyArray<Doc.Doc> => [
  ...addressType(type),
  ...limits(type.limits),
  ...(type.shared === true ? [Doc.text("shared")] : [])
]

const globalType = (type: Types.GlobalType): Doc.Doc =>
  type.mutable ? sexpr("mut", [valueType(type.type)]) : valueType(type.type)

/**
 * Options for {@link print} and {@link field}.
 *
 * @since 0.0.0
 * @category models
 */
export interface Options {
  /** How function bodies print, unless a function sets its own `style`. Defaults to `"flat"`. */
  readonly style?: Module.Style
}

const words = (parts: ReadonlyArray<Doc.Doc>): Doc.Doc => Doc.join(parts, Doc.text(" "))

// A form whose items always go on their own lines, as a block's body does.
const bodyForm = (head: ReadonlyArray<Doc.Doc>, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(
    Doc.text("("),
    words(head),
    Doc.indent(Doc.concat(...Array.map(items, (item) => Doc.concat(Doc.hardline, item)))),
    Doc.text(")")
  )

type Plain = Exclude<Instruction.Instruction, Instruction.Block | Instruction.Loop | Instruction.If>

const memarg = (item: Instruction.Load | Instruction.Store): ReadonlyArray<Doc.Doc> => [
  ...optional(Option.fromUndefinedOr(item.memory), index),
  ...optional(Option.fromUndefinedOr(item.offset), (offset) => Doc.text(`offset=${offset}`)),
  ...optional(Option.fromUndefinedOr(item.align), (align) => Doc.text(`align=${align}`))
]

// The keyword and immediates of an instruction without a body.
const plainParts = (instr: Plain): readonly [string, ...ReadonlyArray<Doc.Doc>] =>
  Match.valueTags(instr, {
    I32Const: (i32Const) => ["i32.const", Doc.text(Literal.integerText(i32Const.value))] as const,
    I64Const: (i64Const) => ["i64.const", Doc.text(Literal.integerText(i64Const.value))] as const,
    F32Const: (f32Const) => ["f32.const", Doc.text(text.float(f32Const.value))] as const,
    F64Const: (f64Const) => ["f64.const", Doc.text(text.float(f64Const.value))] as const,
    Numeric: (numeric) => [numeric.op] as const,
    Drop: () => ["drop"] as const,
    Select: (select) =>
      ["select", ...(select.types === undefined ? [] : [sexpr("result", Array.map(select.types, valueType))])] as const,
    LocalGet: (localGet) => ["local.get", index(localGet.index)] as const,
    LocalSet: (localSet) => ["local.set", index(localSet.index)] as const,
    LocalTee: (localTee) => ["local.tee", index(localTee.index)] as const,
    GlobalGet: (globalGet) => ["global.get", index(globalGet.index)] as const,
    GlobalSet: (globalSet) => ["global.set", index(globalSet.index)] as const,
    Load: (load) => [load.op, ...memarg(load)] as const,
    Store: (store) => [store.op, ...memarg(store)] as const,
    MemorySize: (memorySize) => ["memory.size", ...optional(Option.fromUndefinedOr(memorySize.memory), index)] as const,
    MemoryGrow: (memoryGrow) => ["memory.grow", ...optional(Option.fromUndefinedOr(memoryGrow.memory), index)] as const,
    MemoryFill: (memoryFill) => ["memory.fill", ...optional(Option.fromUndefinedOr(memoryFill.memory), index)] as const,
    MemoryCopy: (memoryCopy) =>
      [
        "memory.copy",
        ...optional(Option.fromUndefinedOr(memoryCopy.destination), index),
        ...optional(Option.fromUndefinedOr(memoryCopy.source), index)
      ] as const,
    MemoryInit: (memoryInit) =>
      ["memory.init", ...optional(Option.fromUndefinedOr(memoryInit.memory), index), index(memoryInit.data)] as const,
    DataDrop: (dataDrop) => ["data.drop", index(dataDrop.data)] as const,
    Nop: () => ["nop"] as const,
    Unreachable: () => ["unreachable"] as const,
    Br: (item) => ["br", index(item.label)] as const,
    BrIf: (brIf) => ["br_if", index(brIf.label)] as const,
    BrTable: (brTable) => ["br_table", ...Array.map(brTable.labels, index), index(brTable.default)] as const,
    Return: () => ["return"] as const,
    Call: (call) => ["call", index(call.func)] as const,
    CallIndirect: (callIndirect) =>
      [
        "call_indirect",
        ...optional(Option.fromUndefinedOr(callIndirect.table), index),
        ...typeUse(callIndirect.type)
      ] as const,
    RefNull: (refNull) => ["ref.null", Doc.text(heapTypeText(refNull.heap))] as const,
    RefIsNull: () => ["ref.is_null"] as const,
    RefFunc: (refFunc) => ["ref.func", index(refFunc.index)] as const
  })

const operandsOf = (instr: Instruction.Instruction): Instruction.Expr =>
  "operands" in instr ? (instr.operands ?? []) : []

const blockHead = (
  keyword: string,
  block: Instruction.Block | Instruction.Loop | Instruction.If
): ReadonlyArray<Doc.Doc> => [
  Doc.text(keyword),
  ...optional(Option.fromUndefinedOr(block.label), identifier),
  ...typeUse(block.type)
]

const flatBody = (body: Instruction.Expr): Doc.Doc =>
  Doc.indent(Doc.concat(...Array.map(body, (instr) => Doc.concat(Doc.hardline, flat(instr)))))

const flatBlock = (head: ReadonlyArray<Doc.Doc>, body: Instruction.Expr): Doc.Doc =>
  Doc.concat(words(head), flatBody(body), Doc.hardline, Doc.text("end"))

// Flat form: operands first, then the instruction; blocks close with `end`.
const flat = (instr: Instruction.Instruction): Doc.Doc =>
  Doc.join(
    [
      ...Array.map(operandsOf(instr), flat),
      Match.value(instr).pipe(
        Match.tag("Block", (block) => flatBlock(blockHead("block", block), block.body)),
        Match.tag("Loop", (loop) => flatBlock(blockHead("loop", loop), loop.body)),
        Match.tag("If", (item) =>
          Doc.concat(
            words(blockHead("if", item)),
            flatBody(item.consequent),
            Array.isReadonlyArrayNonEmpty(item.alternate)
              ? Doc.concat(Doc.hardline, Doc.text("else"), flatBody(item.alternate))
              : Doc.empty,
            Doc.hardline,
            Doc.text("end")
          )
        ),
        Match.orElse((plain) => {
          const [keyword, ...immediates] = plainParts(plain)
          return words([Doc.text(keyword), ...immediates])
        })
      )
    ],
    Doc.hardline
  )

// Folded form: `(op immediates operands…)`, with block bodies on their own lines.
const folded = (instr: Instruction.Instruction): Doc.Doc =>
  Match.value(instr).pipe(
    Match.tag("Block", (block) => bodyForm(blockHead("block", block), Array.map(block.body, folded))),
    Match.tag("Loop", (loop) => bodyForm(blockHead("loop", loop), Array.map(loop.body, folded))),
    Match.tag("If", (item) =>
      bodyForm(blockHead("if", item), [
        ...Array.map(operandsOf(item), folded),
        bodyForm([Doc.text("then")], Array.map(item.consequent, folded)),
        ...(Array.isReadonlyArrayNonEmpty(item.alternate)
          ? [bodyForm([Doc.text("else")], Array.map(item.alternate, folded))]
          : [])
      ])
    ),
    Match.orElse((plain) => {
      const [keyword, ...immediates] = plainParts(plain)
      return form(keyword, immediates, Array.map(operandsOf(plain), folded))
    })
  )

/**
 * Prints an instruction, with its operands, in flat or folded (the default)
 * form.
 *
 * @since 0.0.0
 * @category printing
 */
export const instruction = (instr: Instruction.Instruction, style: Module.Style = "folded"): Doc.Doc =>
  style === "folded" ? folded(instr) : flat(instr)

const expr = (entry: Instruction.Expr): ReadonlyArray<Doc.Doc> => Array.map(entry, folded)

// `(offset e)` and `(item e)` abbreviate to `e` when it is one instruction.
const wrapped = (keyword: string, entry: Instruction.Expr): Doc.Doc =>
  Option.match(
    Option.filter(Array.head(entry), () => entry.length === 1),
    {
      onNone: () => sexpr(keyword, expr(entry)),
      onSome: folded
    }
  )

const inlineExports = (item: { readonly exports?: ReadonlyArray<string> }): ReadonlyArray<Doc.Doc> =>
  Array.map(item.exports ?? [], (name) => sexpr("export", [string(name)]))

const importDesc = (desc: Module.ImportDesc): Doc.Doc =>
  Match.valueTags(desc, {
    FuncImport: (funcImport) => form("func", idOf(funcImport), [...typeUse(funcImport.type)]),
    TableImport: (tableImport) => form("table", idOf(tableImport), [...tableType(tableImport.type)]),
    MemoryImport: (memoryImport) => form("memory", idOf(memoryImport), [...memoryType(memoryImport.type)]),
    GlobalImport: (globalImport) => form("global", idOf(globalImport), [globalType(globalImport.type)])
  })

const dataString = (data: Module.DataString): Doc.Doc =>
  Doc.text(Predicate.isString(data) ? text.string(data) : text.bytes(data))

const dataMode = (mode: Module.Data["mode"]): ReadonlyArray<Doc.Doc> =>
  Match.valueTags(mode, {
    Passive: () => [],
    ActiveData: (activeData) => [
      ...optional(Option.fromUndefinedOr(activeData.memory), (idx) => sexpr("memory", [index(idx)])),
      wrapped("offset", activeData.offset)
    ]
  })

const elemMode = (mode: Module.Elem["mode"]): ReadonlyArray<Doc.Doc> =>
  Match.valueTags(mode, {
    Passive: () => [],
    Declarative: () => [Doc.text("declare")],
    ActiveElem: (activeElem) => [
      ...optional(Option.fromUndefinedOr(activeElem.table), (idx) => sexpr("table", [index(idx)])),
      wrapped("offset", activeElem.offset)
    ]
  })

const elements = (list: Module.Elem["elements"]): ReadonlyArray<Doc.Doc> =>
  Match.valueTags(list, {
    ElemFuncs: (elemFuncs) => [Doc.text("func"), ...Array.map(elemFuncs.funcs, index)],
    ElemExprs: (elemExprs) => [refType(elemExprs.type), ...Array.map(elemExprs.items, (item) => wrapped("item", item))]
  })

// The signature stays a group of its own, so the locals and body below it don't break it.
const func = (fn: Module.Func, options?: Options): Doc.Doc => {
  const style = fn.style ?? options?.style ?? "flat"
  const header = [...inlineExports(fn), ...typeUse(fn.type)]
  const rest = [...declarations("local", fn.locals), ...Array.map(fn.body, (instr) => instruction(instr, style))]
  return Array.isReadonlyArrayNonEmpty(rest)
    ? Doc.concat(
        Doc.group(opening("func", idOf(fn), header)),
        Doc.indent(Doc.concat(...Array.map(rest, (doc) => Doc.concat(Doc.hardline, doc)))),
        Doc.text(")")
      )
    : form("func", idOf(fn), header)
}

const withTrivia = (node: { readonly trivia?: Trivia.Trivia }, doc: Doc.Doc): Doc.Doc => {
  const leading = Array.flatMap(node.trivia?.leading ?? [], text.comment)
  const trailing = Array.flatMap(node.trivia?.trailing ?? [], text.comment)
  return Doc.concat(
    ...Array.map(leading, (line) => Doc.concat(Doc.text(line), Doc.hardline)),
    doc,
    Array.isReadonlyArrayNonEmpty(trailing) ? Doc.lineSuffix(Doc.text(` ${trailing.join(" ")}`)) : Doc.empty
  )
}

/**
 * Prints a module field with its comments.
 *
 * @since 0.0.0
 * @category printing
 */
export const field = (value: Module.ModuleField, options?: Options): Doc.Doc =>
  withTrivia(
    value,
    Match.valueTags(value, {
      Type: (target) => form("type", idOf(target), [funcType(target.type)]),
      Import: (item) => form("import", [string(item.module), string(item.name)], [importDesc(item.desc)]),
      Export: (entry) => form("export", [string(entry.name)], [sexpr(entry.kind, [index(entry.index)])]),
      Func: (fn) => func(fn, options),
      Table: (table) => form("table", idOf(table), [...inlineExports(table), ...tableType(table.type)]),
      Memory: (memory) => form("memory", idOf(memory), [...inlineExports(memory), ...memoryType(memory.type)]),
      Global: (global) =>
        form("global", idOf(global), [...inlineExports(global), globalType(global.type), ...expr(global.init)]),
      Data: (data) => form("data", idOf(data), [...dataMode(data.mode), ...Array.map(data.data, dataString)]),
      Elem: (elem) => form("elem", idOf(elem), [...elemMode(elem.mode), ...elements(elem.elements)]),
      Start: (start) => sexpr("start", [index(start.func)])
    })
  )

/**
 * Prints a module, one field per line, with function bodies in the style
 * `options` gives (flat by default) unless a function sets its own.
 *
 * @example
 * ```ts
 * import * as Printer from "@thomasfosterau/effect-codegen/Printer"
 * import * as Module from "@thomasfosterau/effect-codegen-wasm/Module"
 * import * as Wat from "@thomasfosterau/effect-codegen-wasm/Printer"
 *
 * Printer.print(Wat.print(new Module.Module({ fields: [] }))) // "(module)"
 * ```
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (module: Module.Module, options?: Options): Doc.Doc =>
  withTrivia(
    module,
    Array.isReadonlyArrayNonEmpty(module.fields)
      ? Doc.concat(
          Doc.text("(module"),
          ...Array.map(idOf(module), (id) => Doc.concat(Doc.text(" "), id)),
          Doc.indent(
            Doc.concat(...Array.map(module.fields, (value) => Doc.concat(Doc.hardline, field(value, options))))
          ),
          Doc.text(")")
        )
      : form("module", idOf(module), [])
  )
