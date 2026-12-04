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
const form = (head: string, inline: ReadonlyArray<Doc.Doc>, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.group(
    Doc.concat(
      Doc.text(`(${head}`),
      ...Arr.map(inline, (part) => Doc.concat(Doc.text(" "), part)),
      Doc.indent(Doc.concat(...Arr.map(items, (item) => Doc.concat(Doc.line, item)))),
      Doc.text(")")
    )
  )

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

const plain = (instr: Instruction.Instruction): string =>
  Match.valueTags(instr, {
    I32Const: (i) => `i32.const ${Literal.integerText(i.value)}`,
    I64Const: (i) => `i64.const ${Literal.integerText(i.value)}`,
    F32Const: (i) => `f32.const ${text.float(i.value)}`,
    F64Const: (i) => `f64.const ${text.float(i.value)}`,
    RefNull: (i) => `ref.null ${heapTypeText(i.heap)}`,
    RefFunc: (i) => `ref.func ${indexText(i.index)}`,
    GlobalGet: (i) => `global.get ${indexText(i.index)}`
  })

/**
 * Prints an instruction in folded form, such as `(i32.const 1)`.
 *
 * @since 0.0.0
 * @category printing
 */
export const instruction = (instr: Instruction.Instruction): Doc.Doc => Doc.text(`(${plain(instr)})`)

const expr = (e: Instruction.Expr): ReadonlyArray<Doc.Doc> => Arr.map(e, instruction)

// `(offset e)` and `(item e)` abbreviate to `e` when it is one instruction.
const wrapped = (keyword: string, e: Instruction.Expr): Doc.Doc =>
  Option.match(
    Option.filter(Arr.head(e), () => e.length === 1),
    {
      onNone: () => sexpr(keyword, expr(e)),
      onSome: instruction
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
export const field = (f: Module.ModuleField): Doc.Doc =>
  withTrivia(
    f,
    Match.valueTags(f, {
      Type: (t) => form("type", idOf(t), [funcType(t.type)]),
      Import: (i) => form("import", [string(i.module), string(i.name)], [importDesc(i.desc)]),
      Export: (e) => form("export", [string(e.name)], [sexpr(e.kind, [index(e.index)])]),
      Func: (fn) =>
        form("func", idOf(fn), [...inlineExports(fn), ...typeUse(fn.type), ...declarations("local", fn.locals)]),
      Table: (t) => form("table", idOf(t), [...inlineExports(t), ...tableType(t.type)]),
      Memory: (m) => form("memory", idOf(m), [...inlineExports(m), ...memoryType(m.type)]),
      Global: (g) => form("global", idOf(g), [...inlineExports(g), globalType(g.type), ...expr(g.init)]),
      Data: (d) => form("data", idOf(d), [...dataMode(d.mode), ...Arr.map(d.data, dataString)]),
      Elem: (e) => form("elem", idOf(e), [...elemMode(e.mode), ...elements(e.elements)]),
      Start: (s) => sexpr("start", [index(s.func)])
    })
  )

/**
 * Prints a module, one field per line.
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
export const print = (module: Module.Module): Doc.Doc =>
  withTrivia(
    module,
    Arr.isReadonlyArrayNonEmpty(module.fields)
      ? Doc.concat(
          Doc.text("(module"),
          ...Arr.map(idOf(module), (id) => Doc.concat(Doc.text(" "), id)),
          Doc.indent(Doc.concat(...Arr.map(module.fields, (f) => Doc.concat(Doc.hardline, field(f))))),
          Doc.text(")")
        )
      : form("module", idOf(module), [])
  )
