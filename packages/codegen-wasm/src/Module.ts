/**
 * Modules and their fields, following the text format's grammar for
 * `module` and `modulefield`.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Schema from "effect/Schema"
import * as Id from "./Id.ts"
import * as Instruction from "./Instruction.ts"
import * as Types from "./Types.ts"

// Import, export and module names are UTF-8, so must be well-formed Unicode.
const Name = Literal.StringLiteral.fields.value

const id = Schema.optionalKey(Identifier.Identifier)

/** Inline `(export "name")` abbreviations, printed before the item's type. */
const exports = Schema.optionalKey(Schema.Array(Name))

/**
 * `(type $id (func …))`: a named function type.
 *
 * @since 0.0.0
 * @category fields
 */
export class Type extends Schema.TaggedClass<Type, { readonly Type: unique symbol }>()("Type", {
  id,
  type: Types.FuncType,
  ...Trivia.fields
}) {}

/**
 * The function an import provides.
 *
 * @since 0.0.0
 * @category imports
 */
export class FuncImport extends Schema.TaggedClass<FuncImport, { readonly FuncImport: unique symbol }>()("FuncImport", {
  id,
  type: Types.TypeUse
}) {}

/**
 * @since 0.0.0
 * @category imports
 */
export class TableImport extends Schema.TaggedClass<TableImport, { readonly TableImport: unique symbol }>()(
  "TableImport",
  {
    id,
    type: Types.TableType
  }
) {}

/**
 * @since 0.0.0
 * @category imports
 */
export class MemoryImport extends Schema.TaggedClass<MemoryImport, { readonly MemoryImport: unique symbol }>()(
  "MemoryImport",
  {
    id,
    type: Types.MemoryType
  }
) {}

/**
 * @since 0.0.0
 * @category imports
 */
export class GlobalImport extends Schema.TaggedClass<GlobalImport, { readonly GlobalImport: unique symbol }>()(
  "GlobalImport",
  {
    id,
    type: Types.GlobalType
  }
) {}

/**
 * What an import provides, and the identifier it is known by in this module.
 *
 * @since 0.0.0
 * @category imports
 */
export const ImportDesc = Schema.Union([FuncImport, TableImport, MemoryImport, GlobalImport])

/**
 * @since 0.0.0
 * @category imports
 */
export type ImportDesc = typeof ImportDesc.Type

/**
 * `(import "module" "name" desc)`.
 *
 * @since 0.0.0
 * @category fields
 */
export class Import extends Schema.TaggedClass<Import, { readonly Import: unique symbol }>()("Import", {
  module: Name,
  name: Name,
  desc: ImportDesc,
  ...Trivia.fields
}) {}

/**
 * `(export "name" (kind index))`.
 *
 * @since 0.0.0
 * @category fields
 */
export class Export extends Schema.TaggedClass<Export, { readonly Export: unique symbol }>()("Export", {
  name: Name,
  kind: Schema.Literals(["func", "table", "memory", "global"]),
  index: Id.Index,
  ...Trivia.fields
}) {}

/**
 * A function local, optionally named. Unnamed locals next to each other
 * print together, as `(local i32 i32)`.
 *
 * @since 0.0.0
 * @category models
 */
export class Local extends Schema.TaggedClass<Local, { readonly Local: unique symbol }>()("Local", {
  id,
  type: Types.ValueType
}) {}

/**
 * How a function body prints: `flat`, one instruction per line with
 * `block … end`, or `folded`, as nested S-expressions.
 *
 * @since 0.0.0
 * @category models
 */
export const Style = Schema.Literals(["flat", "folded"])

/**
 * @since 0.0.0
 * @category models
 */
export type Style = typeof Style.Type

/**
 * `(func $id typeuse local* instr*)`. `style` overrides the style the
 * module is printed with, for this function's body.
 *
 * @since 0.0.0
 * @category fields
 */
export class Func extends Schema.TaggedClass<Func, { readonly Func: unique symbol }>()("Func", {
  id,
  exports,
  type: Types.TypeUse,
  locals: Schema.Array(Local),
  body: Instruction.Expr,
  style: Schema.optionalKey(Style),
  ...Trivia.fields
}) {}

/**
 * `(table $id tabletype)`.
 *
 * @since 0.0.0
 * @category fields
 */
export class Table extends Schema.TaggedClass<Table, { readonly Table: unique symbol }>()("Table", {
  id,
  exports,
  type: Types.TableType,
  ...Trivia.fields
}) {}

/**
 * `(memory $id memtype)`.
 *
 * @since 0.0.0
 * @category fields
 */
export class Memory extends Schema.TaggedClass<Memory, { readonly Memory: unique symbol }>()("Memory", {
  id,
  exports,
  type: Types.MemoryType,
  ...Trivia.fields
}) {}

/**
 * `(global $id globaltype expr)`, where `init` is a constant expression.
 *
 * @since 0.0.0
 * @category fields
 */
export class Global extends Schema.TaggedClass<Global, { readonly Global: unique symbol }>()("Global", {
  id,
  exports,
  type: Types.GlobalType,
  init: Instruction.Expr,
  ...Trivia.fields
}) {}

/**
 * A segment that is only used by `memory.init` or `table.init`.
 *
 * @since 0.0.0
 * @category segments
 */
export class Passive extends Schema.TaggedClass<Passive, { readonly Passive: unique symbol }>()("Passive", {}) {}

/**
 * A data segment copied into a memory at instantiation, at the offset its
 * constant expression gives. With no memory, the first one.
 *
 * @since 0.0.0
 * @category segments
 */
export class ActiveData extends Schema.TaggedClass<ActiveData, { readonly ActiveData: unique symbol }>()("ActiveData", {
  memory: Schema.optionalKey(Id.Index),
  offset: Instruction.Expr
}) {}

/**
 * A piece of a data segment's contents: a string, written as UTF-8, or raw
 * bytes.
 *
 * @since 0.0.0
 * @category segments
 */
export const DataString = Schema.Union([Name, Schema.Uint8Array])

/**
 * @since 0.0.0
 * @category segments
 */
export type DataString = typeof DataString.Type

/**
 * `(data $id mode "bytes"*)`.
 *
 * @since 0.0.0
 * @category fields
 */
export class Data extends Schema.TaggedClass<Data, { readonly Data: unique symbol }>()("Data", {
  id,
  mode: Schema.Union([Passive, ActiveData]),
  data: Schema.Array(DataString),
  ...Trivia.fields
}) {}

/**
 * An element segment copied into a table at instantiation. With no table,
 * the first one.
 *
 * @since 0.0.0
 * @category segments
 */
export class ActiveElem extends Schema.TaggedClass<ActiveElem, { readonly ActiveElem: unique symbol }>()("ActiveElem", {
  table: Schema.optionalKey(Id.Index),
  offset: Instruction.Expr
}) {}

/**
 * An element segment that only declares the functions it lists, so
 * `ref.func` may refer to them.
 *
 * @since 0.0.0
 * @category segments
 */
export class Declarative extends Schema.TaggedClass<Declarative, { readonly Declarative: unique symbol }>()(
  "Declarative",
  {}
) {}

/**
 * Elements given as function indices: `func $f $g`.
 *
 * @since 0.0.0
 * @category segments
 */
export class ElemFuncs extends Schema.TaggedClass<ElemFuncs, { readonly ElemFuncs: unique symbol }>()("ElemFuncs", {
  funcs: Schema.Array(Id.Index)
}) {}

/**
 * Elements given as constant expressions of a reference type:
 * `funcref (item (ref.func $f)) (item (ref.null func))`.
 *
 * @since 0.0.0
 * @category segments
 */
export class ElemExprs extends Schema.TaggedClass<ElemExprs, { readonly ElemExprs: unique symbol }>()("ElemExprs", {
  type: Types.RefType,
  items: Schema.Array(Instruction.Expr)
}) {}

/**
 * `(elem $id mode elemlist)`.
 *
 * @since 0.0.0
 * @category fields
 */
export class Elem extends Schema.TaggedClass<Elem, { readonly Elem: unique symbol }>()("Elem", {
  id,
  mode: Schema.Union([Passive, ActiveElem, Declarative]),
  elements: Schema.Union([ElemFuncs, ElemExprs]),
  ...Trivia.fields
}) {}

/**
 * `(start $func)`: the function run at instantiation.
 *
 * @since 0.0.0
 * @category fields
 */
export class Start extends Schema.TaggedClass<Start, { readonly Start: unique symbol }>()("Start", {
  func: Id.Index,
  ...Trivia.fields
}) {}

/**
 * Any module field.
 *
 * @since 0.0.0
 * @category fields
 */
export const ModuleField = Schema.Union([Type, Import, Export, Func, Table, Memory, Global, Data, Elem, Start])

/**
 * @since 0.0.0
 * @category fields
 */
export type ModuleField = typeof ModuleField.Type

/**
 * `(module $id field*)`. Fields print in the order given; the text format
 * allows any order, except that imports must come before the functions,
 * tables, memories and globals the module defines.
 *
 * @since 0.0.0
 * @category models
 */
export class Module extends Schema.TaggedClass<Module, { readonly Module: unique symbol }>()("Module", {
  id,
  fields: Schema.Array(ModuleField),
  ...Trivia.fields
}) {}
