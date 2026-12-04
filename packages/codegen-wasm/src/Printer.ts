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
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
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
    ...Arr.map(inline, (part) => Doc.concat(Doc.text(" "), part)),
    Doc.indent(Doc.concat(...Arr.map(items, (item) => Doc.concat(Doc.line, item))))
  )

const form = (head: string, inline: ReadonlyArray<Doc.Doc>, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.group(Doc.concat(opening(head, inline, items), Doc.text(")")))

const sexpr = (head: string, items: ReadonlyArray<Doc.Doc>): Doc.Doc => form(head, [], items)

// Optional fields are `optionalKey`s, which callers lift with `Option.fromUndefinedOr`.
const optional = <A>(value: Option.Option<A>, f: (a: A) => Doc.Doc): ReadonlyArray<Doc.Doc> =>
  Option.toArray(Option.map(value, f))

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

const heapTypeText = (heap: Types.HeapType): string => (P.isString(heap) ? heap : indexText(heap))

const refType = (type: Types.RefType): Doc.Doc =>
  type.nullable && P.isString(type.heap)
    ? Doc.text(shortRefTypes[type.heap])
    : sexpr("ref", [...(type.nullable ? [Doc.text("null")] : []), Doc.text(heapTypeText(type.heap))])

/**
 * Prints a value type, such as `i32`, `funcref` or `(ref $t)`.
 *
 * @since 0.0.0
 * @category printing
 */
export const valueType = (type: Types.ValueType): Doc.Doc => (P.isString(type) ? Doc.text(type) : refType(type))

// Runs of unnamed declarations share one `(param …)` or `(local …)`; named ones stand alone.
interface Run {
  readonly named: boolean
  readonly items: ReadonlyArray<Doc.Doc>
}

const declarations = (
  keyword: string,
  decls: ReadonlyArray<{ readonly id?: Identifier.Identifier; readonly type: Types.ValueType }>
): ReadonlyArray<Doc.Doc> => {
  const runs = Arr.reduce(decls, Arr.empty<Run>(), (acc, decl): ReadonlyArray<Run> => {
    if (decl.id !== undefined)
      return Arr.append(acc, { named: true, items: [identifier(decl.id), valueType(decl.type)] })
    return Option.match(
      Option.filter(Arr.last(acc), (run) => !run.named),
      {
        onNone: () => Arr.append(acc, { named: false, items: [valueType(decl.type)] }),
        onSome: (run) =>
          Arr.append(Arr.dropRight(acc, 1), { named: false, items: Arr.append(run.items, valueType(decl.type)) })
      }
    )
  })
  return Arr.map(runs, (run) => sexpr(keyword, run.items))
}

const signature = (
  params: ReadonlyArray<Types.Param>,
  results: ReadonlyArray<Types.ValueType>
): ReadonlyArray<Doc.Doc> => [
  ...declarations("param", params),
  ...(Arr.isReadonlyArrayNonEmpty(results) ? [sexpr("result", Arr.map(results, valueType))] : [])
]

const funcType = (type: Types.FuncType): Doc.Doc => sexpr("func", signature(type.params, type.results))

const typeUse = (use: Types.TypeUse): ReadonlyArray<Doc.Doc> => [
  ...optional(Option.fromUndefinedOr(use.index), (idx) => sexpr("type", [index(idx)])),
  ...signature(use.params, use.results)
]

const addressType = (type: { readonly addressType?: Types.AddressType }): ReadonlyArray<Doc.Doc> =>
  type.addressType === "i64" ? [Doc.text("i64")] : []

const limits = (l: Types.Limits): ReadonlyArray<Doc.Doc> => [
  Doc.text(Literal.integerText(l.min)),
  ...optional(Option.fromUndefinedOr(l.max), (max) => Doc.text(Literal.integerText(max)))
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
    Doc.indent(Doc.concat(...Arr.map(items, (item) => Doc.concat(Doc.hardline, item)))),
    Doc.text(")")
  )

type Plain = Exclude<Instruction.Instruction, Instruction.Block | Instruction.Loop | Instruction.If>

const memarg = (i: Instruction.Load | Instruction.Store): ReadonlyArray<Doc.Doc> => [
  ...optional(Option.fromUndefinedOr(i.memory), index),
  ...optional(Option.fromUndefinedOr(i.offset), (offset) => Doc.text(`offset=${offset}`)),
  ...optional(Option.fromUndefinedOr(i.align), (align) => Doc.text(`align=${align}`))
]

// The keyword and immediates of an instruction without a body.
const plainParts = (instr: Plain): readonly [string, ...ReadonlyArray<Doc.Doc>] =>
  Match.valueTags(instr, {
    I32Const: (i) => ["i32.const", Doc.text(Literal.integerText(i.value))] as const,
    I64Const: (i) => ["i64.const", Doc.text(Literal.integerText(i.value))] as const,
    F32Const: (i) => ["f32.const", Doc.text(text.float(i.value))] as const,
    F64Const: (i) => ["f64.const", Doc.text(text.float(i.value))] as const,
    Numeric: (i) => [i.op] as const,
    Drop: () => ["drop"] as const,
    Select: (i) =>
      ["select", ...(i.types === undefined ? [] : [sexpr("result", Arr.map(i.types, valueType))])] as const,
    LocalGet: (i) => ["local.get", index(i.index)] as const,
    LocalSet: (i) => ["local.set", index(i.index)] as const,
    LocalTee: (i) => ["local.tee", index(i.index)] as const,
    GlobalGet: (i) => ["global.get", index(i.index)] as const,
    GlobalSet: (i) => ["global.set", index(i.index)] as const,
    Load: (i) => [i.op, ...memarg(i)] as const,
    Store: (i) => [i.op, ...memarg(i)] as const,
    MemorySize: (i) => ["memory.size", ...optional(Option.fromUndefinedOr(i.memory), index)] as const,
    MemoryGrow: (i) => ["memory.grow", ...optional(Option.fromUndefinedOr(i.memory), index)] as const,
    MemoryFill: (i) => ["memory.fill", ...optional(Option.fromUndefinedOr(i.memory), index)] as const,
    MemoryCopy: (i) =>
      [
        "memory.copy",
        ...optional(Option.fromUndefinedOr(i.destination), index),
        ...optional(Option.fromUndefinedOr(i.source), index)
      ] as const,
    MemoryInit: (i) => ["memory.init", ...optional(Option.fromUndefinedOr(i.memory), index), index(i.data)] as const,
    DataDrop: (i) => ["data.drop", index(i.data)] as const,
    Nop: () => ["nop"] as const,
    Unreachable: () => ["unreachable"] as const,
    Br: (i) => ["br", index(i.label)] as const,
    BrIf: (i) => ["br_if", index(i.label)] as const,
    BrTable: (i) => ["br_table", ...Arr.map(i.labels, index), index(i.default)] as const,
    Return: () => ["return"] as const,
    Call: (i) => ["call", index(i.func)] as const,
    CallIndirect: (i) =>
      ["call_indirect", ...optional(Option.fromUndefinedOr(i.table), index), ...typeUse(i.type)] as const,
    RefNull: (i) => ["ref.null", Doc.text(heapTypeText(i.heap))] as const,
    RefIsNull: () => ["ref.is_null"] as const,
    RefFunc: (i) => ["ref.func", index(i.index)] as const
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
  Doc.indent(Doc.concat(...Arr.map(body, (instr) => Doc.concat(Doc.hardline, flat(instr)))))

const flatBlock = (head: ReadonlyArray<Doc.Doc>, body: Instruction.Expr): Doc.Doc =>
  Doc.concat(words(head), flatBody(body), Doc.hardline, Doc.text("end"))

// Flat form: operands first, then the instruction; blocks close with `end`.
const flat = (instr: Instruction.Instruction): Doc.Doc =>
  Doc.join(
    [
      ...Arr.map(operandsOf(instr), flat),
      Match.value(instr).pipe(
        Match.tag("Block", (b) => flatBlock(blockHead("block", b), b.body)),
        Match.tag("Loop", (l) => flatBlock(blockHead("loop", l), l.body)),
        Match.tag("If", (i) =>
          Doc.concat(
            words(blockHead("if", i)),
            flatBody(i.consequent),
            Arr.isReadonlyArrayNonEmpty(i.alternate)
              ? Doc.concat(Doc.hardline, Doc.text("else"), flatBody(i.alternate))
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
    Match.tag("Block", (b) => bodyForm(blockHead("block", b), Arr.map(b.body, folded))),
    Match.tag("Loop", (l) => bodyForm(blockHead("loop", l), Arr.map(l.body, folded))),
    Match.tag("If", (i) =>
      bodyForm(blockHead("if", i), [
        ...Arr.map(operandsOf(i), folded),
        bodyForm([Doc.text("then")], Arr.map(i.consequent, folded)),
        ...(Arr.isReadonlyArrayNonEmpty(i.alternate)
          ? [bodyForm([Doc.text("else")], Arr.map(i.alternate, folded))]
          : [])
      ])
    ),
    Match.orElse((plain) => {
      const [keyword, ...immediates] = plainParts(plain)
      return form(keyword, immediates, Arr.map(operandsOf(plain), folded))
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

const expr = (e: Instruction.Expr): ReadonlyArray<Doc.Doc> => Arr.map(e, folded)

// `(offset e)` and `(item e)` abbreviate to `e` when it is one instruction.
const wrapped = (keyword: string, e: Instruction.Expr): Doc.Doc =>
  Option.match(
    Option.filter(Arr.head(e), () => e.length === 1),
    {
      onNone: () => sexpr(keyword, expr(e)),
      onSome: folded
    }
  )

const inlineExports = (item: { readonly exports?: ReadonlyArray<string> }): ReadonlyArray<Doc.Doc> =>
  Arr.map(item.exports ?? [], (name) => sexpr("export", [string(name)]))

const importDesc = (desc: Module.ImportDesc): Doc.Doc =>
  Match.valueTags(desc, {
    FuncImport: (d) => form("func", idOf(d), [...typeUse(d.type)]),
    TableImport: (d) => form("table", idOf(d), [...tableType(d.type)]),
    MemoryImport: (d) => form("memory", idOf(d), [...memoryType(d.type)]),
    GlobalImport: (d) => form("global", idOf(d), [globalType(d.type)])
  })

const dataString = (data: Module.DataString): Doc.Doc =>
  Doc.text(P.isString(data) ? text.string(data) : text.bytes(data))

const dataMode = (mode: Module.Data["mode"]): ReadonlyArray<Doc.Doc> =>
  Match.valueTags(mode, {
    Passive: () => [],
    ActiveData: (m) => [
      ...optional(Option.fromUndefinedOr(m.memory), (idx) => sexpr("memory", [index(idx)])),
      wrapped("offset", m.offset)
    ]
  })

const elemMode = (mode: Module.Elem["mode"]): ReadonlyArray<Doc.Doc> =>
  Match.valueTags(mode, {
    Passive: () => [],
    Declarative: () => [Doc.text("declare")],
    ActiveElem: (m) => [
      ...optional(Option.fromUndefinedOr(m.table), (idx) => sexpr("table", [index(idx)])),
      wrapped("offset", m.offset)
    ]
  })

const elements = (list: Module.Elem["elements"]): ReadonlyArray<Doc.Doc> =>
  Match.valueTags(list, {
    ElemFuncs: (l) => [Doc.text("func"), ...Arr.map(l.funcs, index)],
    ElemExprs: (l) => [refType(l.type), ...Arr.map(l.items, (item) => wrapped("item", item))]
  })

// The signature stays a group of its own, so the locals and body below it don't break it.
const func = (fn: Module.Func, options?: Options): Doc.Doc => {
  const style = fn.style ?? options?.style ?? "flat"
  const header = [...inlineExports(fn), ...typeUse(fn.type)]
  const rest = [...declarations("local", fn.locals), ...Arr.map(fn.body, (instr) => instruction(instr, style))]
  return Arr.isReadonlyArrayNonEmpty(rest)
    ? Doc.concat(
        Doc.group(opening("func", idOf(fn), header)),
        Doc.indent(Doc.concat(...Arr.map(rest, (doc) => Doc.concat(Doc.hardline, doc)))),
        Doc.text(")")
      )
    : form("func", idOf(fn), header)
}

const withTrivia = (node: { readonly trivia?: Trivia.Trivia }, doc: Doc.Doc): Doc.Doc => {
  const leading = Arr.flatMap(node.trivia?.leading ?? [], text.comment)
  const trailing = Arr.flatMap(node.trivia?.trailing ?? [], text.comment)
  return Doc.concat(
    ...Arr.map(leading, (line) => Doc.concat(Doc.text(line), Doc.hardline)),
    doc,
    Arr.isReadonlyArrayNonEmpty(trailing) ? Doc.lineSuffix(Doc.text(` ${trailing.join(" ")}`)) : Doc.empty
  )
}

/**
 * Prints a module field with its comments.
 *
 * @since 0.0.0
 * @category printing
 */
export const field = (f: Module.ModuleField, options?: Options): Doc.Doc =>
  withTrivia(
    f,
    Match.valueTags(f, {
      Type: (t) => form("type", idOf(t), [funcType(t.type)]),
      Import: (i) => form("import", [string(i.module), string(i.name)], [importDesc(i.desc)]),
      Export: (e) => form("export", [string(e.name)], [sexpr(e.kind, [index(e.index)])]),
      Func: (fn) => func(fn, options),
      Table: (t) => form("table", idOf(t), [...inlineExports(t), ...tableType(t.type)]),
      Memory: (m) => form("memory", idOf(m), [...inlineExports(m), ...memoryType(m.type)]),
      Global: (g) => form("global", idOf(g), [...inlineExports(g), globalType(g.type), ...expr(g.init)]),
      Data: (d) => form("data", idOf(d), [...dataMode(d.mode), ...Arr.map(d.data, dataString)]),
      Elem: (e) => form("elem", idOf(e), [...elemMode(e.mode), ...elements(e.elements)]),
      Start: (s) => sexpr("start", [index(s.func)])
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
    Arr.isReadonlyArrayNonEmpty(module.fields)
      ? Doc.concat(
          Doc.text("(module"),
          ...Arr.map(idOf(module), (id) => Doc.concat(Doc.text(" "), id)),
          Doc.indent(Doc.concat(...Arr.map(module.fields, (f) => Doc.concat(Doc.hardline, field(f, options))))),
          Doc.text(")")
        )
      : form("module", idOf(module), [])
  )
