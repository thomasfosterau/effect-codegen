/**
 * Value, reference, function, table, memory and global types.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Schema from "effect/Schema"
import * as Id from "./Id.ts"

/**
 * @since 0.0.0
 * @category models
 */
export const NumType = Schema.Literals(["i32", "i64", "f32", "f64"])

/**
 * @since 0.0.0
 * @category models
 */
export type NumType = typeof NumType.Type

/**
 * @since 0.0.0
 * @category models
 */
export const VecType = Schema.Literal("v128")

/**
 * @since 0.0.0
 * @category models
 */
export type VecType = typeof VecType.Type

/**
 * The heap types the specification names, from reference types (`func`,
 * `extern`), garbage collection (`any`, `eq`, `i31`, `struct`, `array` and
 * the bottom types) and exception handling (`exn`, `noexn`).
 *
 * @since 0.0.0
 * @category models
 */
export const AbstractHeapType = Schema.Literals([
  "func",
  "extern",
  "any",
  "eq",
  "i31",
  "struct",
  "array",
  "none",
  "nofunc",
  "noextern",
  "exn",
  "noexn"
])

/**
 * @since 0.0.0
 * @category models
 */
export type AbstractHeapType = typeof AbstractHeapType.Type

/**
 * An abstract heap type, or a concrete one given by a type index.
 *
 * @since 0.0.0
 * @category models
 */
export const HeapType = Schema.Union([AbstractHeapType, Id.Index])

/**
 * @since 0.0.0
 * @category models
 */
export type HeapType = typeof HeapType.Type

/**
 * A reference type, `(ref null? heaptype)`. Nullable abstract types print in
 * their short form, such as `funcref` for `(ref null func)`.
 *
 * @since 0.0.0
 * @category models
 */
export class RefType extends Schema.TaggedClass<RefType, { readonly RefType: unique symbol }>()("RefType", {
  nullable: Schema.Boolean,
  heap: HeapType
}) {}

/**
 * `funcref`: a nullable reference to any function.
 *
 * @since 0.0.0
 * @category constructors
 */
export const funcref: RefType = new RefType({ nullable: true, heap: "func" })

/**
 * `externref`: a nullable reference to a host value.
 *
 * @since 0.0.0
 * @category constructors
 */
export const externref: RefType = new RefType({ nullable: true, heap: "extern" })

/**
 * The type of a parameter, local, result or global.
 *
 * @since 0.0.0
 * @category models
 */
export const ValueType = Schema.Union([NumType, VecType, RefType])

/**
 * @since 0.0.0
 * @category models
 */
export type ValueType = typeof ValueType.Type

/**
 * A function parameter, optionally named so the body can refer to it.
 *
 * @since 0.0.0
 * @category models
 */
export class Param extends Schema.TaggedClass<Param, { readonly Param: unique symbol }>()("Param", {
  id: Schema.optionalKey(Identifier.Identifier),
  type: ValueType
}) {}

/**
 * A function signature, `(func (param …) (result …))`. Unnamed parameters
 * next to each other print together, as `(param i32 i32)`.
 *
 * @since 0.0.0
 * @category models
 */
export class FuncType extends Schema.TaggedClass<FuncType, { readonly FuncType: unique symbol }>()("FuncType", {
  params: Schema.Array(Param),
  results: Schema.Array(ValueType)
}) {}

/**
 * How a function or import gives its signature: a type index, an inline
 * signature, or both (which must then agree).
 *
 * @since 0.0.0
 * @category models
 */
export class TypeUse extends Schema.TaggedClass<TypeUse, { readonly TypeUse: unique symbol }>()("TypeUse", {
  index: Schema.optionalKey(Id.Index),
  params: Schema.Array(Param),
  results: Schema.Array(ValueType)
}) {}

const u64 = Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 0n, maximum: 2n ** 64n - 1n }))

/**
 * The size bounds of a table or memory, in elements or pages.
 *
 * @since 0.0.0
 * @category models
 */
export class Limits extends Schema.TaggedClass<Limits, { readonly Limits: unique symbol }>()("Limits", {
  min: u64,
  max: Schema.optionalKey(u64)
}) {}

/**
 * The type a table or memory is addressed by: `i64` for 64-bit memories and
 * tables, `i32` (the default, which isn't printed) otherwise.
 *
 * @since 0.0.0
 * @category models
 */
export const AddressType = Schema.Literals(["i32", "i64"])

/**
 * @since 0.0.0
 * @category models
 */
export type AddressType = typeof AddressType.Type

/**
 * @since 0.0.0
 * @category models
 */
export class TableType extends Schema.TaggedClass<TableType, { readonly TableType: unique symbol }>()("TableType", {
  addressType: Schema.optionalKey(AddressType),
  limits: Limits,
  element: RefType
}) {}

/**
 * A memory type. `shared` memories come from the threads proposal.
 *
 * @since 0.0.0
 * @category models
 */
export class MemoryType extends Schema.TaggedClass<MemoryType, { readonly MemoryType: unique symbol }>()("MemoryType", {
  addressType: Schema.optionalKey(AddressType),
  limits: Limits,
  shared: Schema.optionalKey(Schema.Boolean)
}) {}

/**
 * @since 0.0.0
 * @category models
 */
export class GlobalType extends Schema.TaggedClass<GlobalType, { readonly GlobalType: unique symbol }>()("GlobalType", {
  mutable: Schema.Boolean,
  type: ValueType
}) {}
