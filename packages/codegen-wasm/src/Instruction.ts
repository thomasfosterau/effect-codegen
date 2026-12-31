/**
 * Instructions: numeric, parametric, variable, memory, control and
 * reference. Instructions that consume values can hold the instructions that
 * produce them as `operands`, which print nested in folded form and before
 * the instruction in flat form.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Array from "effect/Array"
import * as Schema from "effect/Schema"
import * as Id from "./Id.ts"
import * as Types from "./Types.ts"

/**
 * The schema of {@link Instruction}, spelt out so that constructors of nodes
 * holding instructions take instructions rather than `unknown`.
 *
 * @since 0.0.0
 * @category models
 */
export interface InstructionSchema extends Schema.Schema<Instruction> {
  readonly "~type.make.in": Instruction
}

const instructions = Schema.Array(Schema.suspend((): InstructionSchema => Instruction))

/** The instructions that produce this one's inputs, in stack order. */
const operands = Schema.optionalKey(instructions)

const label = Schema.optionalKey(Identifier.Identifier)

// Integer constants take signed or unsigned values; both wrap to the same bits.
const intRange = (bits: bigint) =>
  Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: -(2n ** (bits - 1n)), maximum: 2n ** bits - 1n }))

/**
 * `i32.const`, taking any value from -2³¹ to 2³² - 1.
 *
 * @since 0.0.0
 * @category numeric
 */
export class I32Const extends Schema.TaggedClass<I32Const, { readonly I32Const: unique symbol }>()("I32Const", {
  value: intRange(32n)
}) {}

/**
 * `i64.const`, taking any value from -2⁶³ to 2⁶⁴ - 1.
 *
 * @since 0.0.0
 * @category numeric
 */
export class I64Const extends Schema.TaggedClass<I64Const, { readonly I64Const: unique symbol }>()("I64Const", {
  value: intRange(64n)
}) {}

/**
 * `f32.const`. The value must be exactly representable in single precision
 * (see `Math.fround`), so the printed decimal reads back as the same bits.
 * NaN and the infinities print as `nan`, `inf` and `-inf`.
 *
 * @since 0.0.0
 * @category numeric
 */
export class F32Const extends Schema.TaggedClass<F32Const, { readonly F32Const: unique symbol }>()("F32Const", {
  value: Schema.Number.check(
    Schema.makeFilter(
      (count) =>
        Number.isNaN(count) || Object.is(Math.fround(count), count) || "an f32 must be a single-precision value",
      {
        identifier: "Float32",
        title: "single-precision float",
        description: "a number exactly representable as a 32-bit float"
      }
    )
  )
}) {}

/**
 * `f64.const`. NaN and the infinities print as `nan`, `inf` and `-inf`.
 *
 * @since 0.0.0
 * @category numeric
 */
export class F64Const extends Schema.TaggedClass<F64Const, { readonly F64Const: unique symbol }>()("F64Const", {
  value: Schema.Number
}) {}

const intOps = [
  "clz",
  "ctz",
  "popcnt",
  "add",
  "sub",
  "mul",
  "div_s",
  "div_u",
  "rem_s",
  "rem_u",
  "and",
  "or",
  "xor",
  "shl",
  "shr_s",
  "shr_u",
  "rotl",
  "rotr",
  "eqz",
  "eq",
  "ne",
  "lt_s",
  "lt_u",
  "gt_s",
  "gt_u",
  "le_s",
  "le_u",
  "ge_s",
  "ge_u",
  "extend8_s",
  "extend16_s"
] as const

const floatOps = [
  "abs",
  "neg",
  "ceil",
  "floor",
  "trunc",
  "nearest",
  "sqrt",
  "add",
  "sub",
  "mul",
  "div",
  "min",
  "max",
  "copysign",
  "eq",
  "ne",
  "lt",
  "gt",
  "le",
  "ge"
] as const

const conversions = [
  "i32.wrap_i64",
  "i32.trunc_f32_s",
  "i32.trunc_f32_u",
  "i32.trunc_f64_s",
  "i32.trunc_f64_u",
  "i32.trunc_sat_f32_s",
  "i32.trunc_sat_f32_u",
  "i32.trunc_sat_f64_s",
  "i32.trunc_sat_f64_u",
  "i64.trunc_f32_s",
  "i64.trunc_f32_u",
  "i64.trunc_f64_s",
  "i64.trunc_f64_u",
  "i64.trunc_sat_f32_s",
  "i64.trunc_sat_f32_u",
  "i64.trunc_sat_f64_s",
  "i64.trunc_sat_f64_u",
  "i64.extend_i32_s",
  "i64.extend_i32_u",
  "f32.convert_i32_s",
  "f32.convert_i32_u",
  "f32.convert_i64_s",
  "f32.convert_i64_u",
  "f64.convert_i32_s",
  "f64.convert_i32_u",
  "f64.convert_i64_s",
  "f64.convert_i64_u",
  "f32.demote_f64",
  "f64.promote_f32",
  "i32.reinterpret_f32",
  "i64.reinterpret_f64",
  "f32.reinterpret_i32",
  "f64.reinterpret_i64"
] as const

type Prefixed<P extends string, Ops extends ReadonlyArray<string>> = `${P}.${Ops[number]}`

const prefixed = <P extends string, const Ops extends ReadonlyArray<string>>(
  types: ReadonlyArray<P>,
  ops: Ops
): ReadonlyArray<Prefixed<P, Ops>> =>
  Array.flatMap(types, (type) => Array.map(ops, (op): Prefixed<P, Ops> => `${type}.${op}`))

/**
 * Every numeric operator that takes no immediates: arithmetic, bitwise,
 * comparison and conversion, such as `i32.add`, `f64.sqrt` or
 * `i64.extend_i32_u`.
 *
 * @since 0.0.0
 * @category numeric
 */
export type NumericOp =
  | Prefixed<"i32" | "i64", typeof intOps>
  | "i64.extend32_s"
  | Prefixed<"f32" | "f64", typeof floatOps>
  | (typeof conversions)[number]

const numericOps: ReadonlyArray<NumericOp> = [
  ...prefixed(["i32", "i64"], intOps),
  "i64.extend32_s",
  ...prefixed(["f32", "f64"], floatOps),
  ...conversions
]

/**
 * @since 0.0.0
 * @category numeric
 */
export const NumericOp: Schema.Schema<NumericOp> = Schema.Literals(numericOps)

/**
 * A numeric instruction, such as `i32.add`.
 *
 * @since 0.0.0
 * @category numeric
 */
export class Numeric extends Schema.TaggedClass<Numeric, { readonly Numeric: unique symbol }>()("Numeric", {
  op: NumericOp,
  operands
}) {}

/**
 * `drop`: discards a value.
 *
 * @since 0.0.0
 * @category parametric
 */
export class Drop extends Schema.TaggedClass<Drop, { readonly Drop: unique symbol }>()("Drop", {
  operands
}) {}

/**
 * `select`: picks one of two values. Reference values need their type given.
 *
 * @since 0.0.0
 * @category parametric
 */
export class Select extends Schema.TaggedClass<Select, { readonly Select: unique symbol }>()("Select", {
  types: Schema.optionalKey(Schema.Array(Types.ValueType)),
  operands
}) {}

/**
 * `local.get`.
 *
 * @since 0.0.0
 * @category variables
 */
export class LocalGet extends Schema.TaggedClass<LocalGet, { readonly LocalGet: unique symbol }>()("LocalGet", {
  index: Id.Index
}) {}

/**
 * `local.set`.
 *
 * @since 0.0.0
 * @category variables
 */
export class LocalSet extends Schema.TaggedClass<LocalSet, { readonly LocalSet: unique symbol }>()("LocalSet", {
  index: Id.Index,
  operands
}) {}

/**
 * `local.tee`: sets a local and keeps the value on the stack.
 *
 * @since 0.0.0
 * @category variables
 */
export class LocalTee extends Schema.TaggedClass<LocalTee, { readonly LocalTee: unique symbol }>()("LocalTee", {
  index: Id.Index,
  operands
}) {}

/**
 * `global.get`.
 *
 * @since 0.0.0
 * @category variables
 */
export class GlobalGet extends Schema.TaggedClass<GlobalGet, { readonly GlobalGet: unique symbol }>()("GlobalGet", {
  index: Id.Index
}) {}

/**
 * `global.set`.
 *
 * @since 0.0.0
 * @category variables
 */
export class GlobalSet extends Schema.TaggedClass<GlobalSet, { readonly GlobalSet: unique symbol }>()("GlobalSet", {
  index: Id.Index,
  operands
}) {}

/**
 * The loads, such as `i32.load` or `i64.load8_u`.
 *
 * @since 0.0.0
 * @category memory
 */
export const LoadOp = Schema.Literals([
  "i32.load",
  "i64.load",
  "f32.load",
  "f64.load",
  "i32.load8_s",
  "i32.load8_u",
  "i32.load16_s",
  "i32.load16_u",
  "i64.load8_s",
  "i64.load8_u",
  "i64.load16_s",
  "i64.load16_u",
  "i64.load32_s",
  "i64.load32_u"
])

/**
 * @since 0.0.0
 * @category memory
 */
export type LoadOp = typeof LoadOp.Type

/**
 * The stores, such as `i32.store` or `i64.store8`.
 *
 * @since 0.0.0
 * @category memory
 */
export const StoreOp = Schema.Literals([
  "i32.store",
  "i64.store",
  "f32.store",
  "f64.store",
  "i32.store8",
  "i32.store16",
  "i64.store8",
  "i64.store16",
  "i64.store32"
])

/**
 * @since 0.0.0
 * @category memory
 */
export type StoreOp = typeof StoreOp.Type

const memory = Schema.optionalKey(Id.Index)

// A memory argument: `offset=` is a byte offset; `align=` a power of two, in bytes.
const memarg = {
  memory,
  offset: Schema.optionalKey(Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 0n, maximum: 2n ** 64n - 1n }))),
  align: Schema.optionalKey(
    Schema.BigInt.check(
      Schema.makeFilter(
        (count) => (count > 0n && (count & (count - 1n)) === 0n) || "an alignment must be a power of two",
        {
          identifier: "PowerOfTwo",
          title: "power of two",
          description: "a positive power of two"
        }
      )
    )
  )
}

/**
 * A load from memory. With no `memory`, the first one.
 *
 * @since 0.0.0
 * @category memory
 */
export class Load extends Schema.TaggedClass<Load, { readonly Load: unique symbol }>()("Load", {
  op: LoadOp,
  ...memarg,
  operands
}) {}

/**
 * A store to memory. With no `memory`, the first one.
 *
 * @since 0.0.0
 * @category memory
 */
export class Store extends Schema.TaggedClass<Store, { readonly Store: unique symbol }>()("Store", {
  op: StoreOp,
  ...memarg,
  operands
}) {}

/**
 * `memory.size`, in pages.
 *
 * @since 0.0.0
 * @category memory
 */
export class MemorySize extends Schema.TaggedClass<MemorySize, { readonly MemorySize: unique symbol }>()("MemorySize", {
  memory
}) {}

/**
 * `memory.grow`, by a number of pages.
 *
 * @since 0.0.0
 * @category memory
 */
export class MemoryGrow extends Schema.TaggedClass<MemoryGrow, { readonly MemoryGrow: unique symbol }>()("MemoryGrow", {
  memory,
  operands
}) {}

/**
 * `memory.fill`.
 *
 * @since 0.0.0
 * @category memory
 */
export class MemoryFill extends Schema.TaggedClass<MemoryFill, { readonly MemoryFill: unique symbol }>()("MemoryFill", {
  memory,
  operands
}) {}

/**
 * `memory.copy`, from `source` to `destination` (both the first memory when
 * omitted).
 *
 * @since 0.0.0
 * @category memory
 */
export class MemoryCopy extends Schema.TaggedClass<MemoryCopy, { readonly MemoryCopy: unique symbol }>()("MemoryCopy", {
  destination: memory,
  source: memory,
  operands
}) {}

/**
 * `memory.init`: copies from a passive data segment.
 *
 * @since 0.0.0
 * @category memory
 */
export class MemoryInit extends Schema.TaggedClass<MemoryInit, { readonly MemoryInit: unique symbol }>()("MemoryInit", {
  memory,
  data: Id.Index,
  operands
}) {}

/**
 * `data.drop`.
 *
 * @since 0.0.0
 * @category memory
 */
export class DataDrop extends Schema.TaggedClass<DataDrop, { readonly DataDrop: unique symbol }>()("DataDrop", {
  data: Id.Index
}) {}

/**
 * `nop`.
 *
 * @since 0.0.0
 * @category control
 */
export class Nop extends Schema.TaggedClass<Nop, { readonly Nop: unique symbol }>()("Nop", {}) {}

/**
 * `unreachable`: traps.
 *
 * @since 0.0.0
 * @category control
 */
export class Unreachable extends Schema.TaggedClass<Unreachable, { readonly Unreachable: unique symbol }>()(
  "Unreachable",
  {}
) {}

/**
 * `block`: a branch to its label jumps to its end. `type` is its block type
 * (results, and with multi-value, parameters).
 *
 * @since 0.0.0
 * @category control
 */
export class Block extends Schema.TaggedClass<Block, { readonly Block: unique symbol }>()("Block", {
  label,
  type: Types.TypeUse,
  body: instructions
}) {}

/**
 * `loop`: a branch to its label jumps back to its start.
 *
 * @since 0.0.0
 * @category control
 */
export class Loop extends Schema.TaggedClass<Loop, { readonly Loop: unique symbol }>()("Loop", {
  label,
  type: Types.TypeUse,
  body: instructions
}) {}

/**
 * `if … else … end`. The condition is the last of its `operands`; an empty
 * `alternate` prints no `else`.
 *
 * @since 0.0.0
 * @category control
 */
export class If extends Schema.TaggedClass<If, { readonly If: unique symbol }>()("If", {
  label,
  type: Types.TypeUse,
  consequent: instructions,
  alternate: instructions,
  operands
}) {}

/**
 * `br`: branches to a label, by identifier or relative depth.
 *
 * @since 0.0.0
 * @category control
 */
export class Br extends Schema.TaggedClass<Br, { readonly Br: unique symbol }>()("Br", {
  label: Id.Index,
  operands
}) {}

/**
 * `br_if`: branches when its last operand is non-zero.
 *
 * @since 0.0.0
 * @category control
 */
export class BrIf extends Schema.TaggedClass<BrIf, { readonly BrIf: unique symbol }>()("BrIf", {
  label: Id.Index,
  operands
}) {}

/**
 * `br_table`: branches to `labels[i]`, or to `default` when `i` is out of
 * range.
 *
 * @since 0.0.0
 * @category control
 */
export class BrTable extends Schema.TaggedClass<BrTable, { readonly BrTable: unique symbol }>()("BrTable", {
  labels: Schema.Array(Id.Index),
  default: Id.Index,
  operands
}) {}

/**
 * `return`.
 *
 * @since 0.0.0
 * @category control
 */
export class Return extends Schema.TaggedClass<Return, { readonly Return: unique symbol }>()("Return", {
  operands
}) {}

/**
 * `call`.
 *
 * @since 0.0.0
 * @category control
 */
export class Call extends Schema.TaggedClass<Call, { readonly Call: unique symbol }>()("Call", {
  func: Id.Index,
  operands
}) {}

/**
 * `call_indirect`: calls the function at an index in a table (the first when
 * omitted), checked against `type`.
 *
 * @since 0.0.0
 * @category control
 */
export class CallIndirect extends Schema.TaggedClass<CallIndirect, { readonly CallIndirect: unique symbol }>()(
  "CallIndirect",
  {
    table: Schema.optionalKey(Id.Index),
    type: Types.TypeUse,
    operands
  }
) {}

/**
 * `ref.null`: the null reference of a heap type.
 *
 * @since 0.0.0
 * @category references
 */
export class RefNull extends Schema.TaggedClass<RefNull, { readonly RefNull: unique symbol }>()("RefNull", {
  heap: Types.HeapType
}) {}

/**
 * `ref.is_null`.
 *
 * @since 0.0.0
 * @category references
 */
export class RefIsNull extends Schema.TaggedClass<RefIsNull, { readonly RefIsNull: unique symbol }>()("RefIsNull", {
  operands
}) {}

/**
 * `ref.func`: a reference to a function.
 *
 * @since 0.0.0
 * @category references
 */
export class RefFunc extends Schema.TaggedClass<RefFunc, { readonly RefFunc: unique symbol }>()("RefFunc", {
  index: Id.Index
}) {}

/**
 * Any instruction.
 *
 * @since 0.0.0
 * @category models
 */
export type Instruction =
  | I32Const
  | I64Const
  | F32Const
  | F64Const
  | Numeric
  | Drop
  | Select
  | LocalGet
  | LocalSet
  | LocalTee
  | GlobalGet
  | GlobalSet
  | Load
  | Store
  | MemorySize
  | MemoryGrow
  | MemoryFill
  | MemoryCopy
  | MemoryInit
  | DataDrop
  | Nop
  | Unreachable
  | Block
  | Loop
  | If
  | Br
  | BrIf
  | BrTable
  | Return
  | Call
  | CallIndirect
  | RefNull
  | RefIsNull
  | RefFunc

/**
 * @since 0.0.0
 * @category models
 */
export const Instruction: InstructionSchema = Schema.Union([
  I32Const,
  I64Const,
  F32Const,
  F64Const,
  Numeric,
  Drop,
  Select,
  LocalGet,
  LocalSet,
  LocalTee,
  GlobalGet,
  GlobalSet,
  Load,
  Store,
  MemorySize,
  MemoryGrow,
  MemoryFill,
  MemoryCopy,
  MemoryInit,
  DataDrop,
  Nop,
  Unreachable,
  Block,
  Loop,
  If,
  Br,
  BrIf,
  BrTable,
  Return,
  Call,
  CallIndirect,
  RefNull,
  RefIsNull,
  RefFunc
])

/**
 * An instruction sequence: a function body, a block's body, or a constant
 * expression.
 *
 * @since 0.0.0
 * @category models
 */
export const Expr = instructions

/**
 * @since 0.0.0
 * @category models
 */
export type Expr = ReadonlyArray<Instruction>
