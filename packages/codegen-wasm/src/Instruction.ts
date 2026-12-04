/**
 * Instructions. So far, the ones constant expressions use: global
 * initialisers and segment offsets.
 *
 * @since 0.0.0
 */
import * as Schema from "effect/Schema"
import * as Id from "./Id.ts"
import * as Types from "./Types.ts"

// Integer constants take signed or unsigned values; both wrap to the same bits.
const intRange = (bits: bigint) =>
  Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: -(2n ** (bits - 1n)), maximum: 2n ** bits - 1n }))

/**
 * `i32.const`, taking any value from -2³¹ to 2³² - 1.
 *
 * @since 0.0.0
 * @category constants
 */
export class I32Const extends Schema.TaggedClass<I32Const, { readonly I32Const: unique symbol }>()("I32Const", {
  value: intRange(32n)
}) {}

/**
 * `i64.const`, taking any value from -2⁶³ to 2⁶⁴ - 1.
 *
 * @since 0.0.0
 * @category constants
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
 * @category constants
 */
export class F32Const extends Schema.TaggedClass<F32Const, { readonly F32Const: unique symbol }>()("F32Const", {
  value: Schema.Number.check(
    Schema.makeFilter(
      (n) => Number.isNaN(n) || Object.is(Math.fround(n), n) || "an f32 must be a single-precision value",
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
 * @category constants
 */
export class F64Const extends Schema.TaggedClass<F64Const, { readonly F64Const: unique symbol }>()("F64Const", {
  value: Schema.Number
}) {}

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
 * `ref.func`: a reference to a function.
 *
 * @since 0.0.0
 * @category references
 */
export class RefFunc extends Schema.TaggedClass<RefFunc, { readonly RefFunc: unique symbol }>()("RefFunc", {
  index: Id.Index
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
 * Any instruction.
 *
 * @since 0.0.0
 * @category models
 */
export const Instruction = Schema.Union([I32Const, I64Const, F32Const, F64Const, RefNull, RefFunc, GlobalGet])

/**
 * @since 0.0.0
 * @category models
 */
export type Instruction = typeof Instruction.Type

/**
 * An instruction sequence, such as a constant expression.
 *
 * @since 0.0.0
 * @category models
 */
export const Expr = Schema.Array(Instruction)

/**
 * @since 0.0.0
 * @category models
 */
export type Expr = typeof Expr.Type
