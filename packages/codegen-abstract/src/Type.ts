/**
 * The small type vocabulary every abstract expression has, which each
 * language lowers to its own types.
 *
 * @since 0.0.0
 */
import * as Arr from "effect/Array"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"

/**
 * @since 0.0.0
 * @category models
 */
export class Bool extends Schema.TaggedClass<Bool, { readonly Bool: unique symbol }>()("Bool", {}) {}

/**
 * @since 0.0.0
 * @category models
 */
export class Int32 extends Schema.TaggedClass<Int32, { readonly Int32: unique symbol }>()("Int32", {}) {}

/**
 * @since 0.0.0
 * @category models
 */
export class UInt32 extends Schema.TaggedClass<UInt32, { readonly UInt32: unique symbol }>()("UInt32", {}) {}

/**
 * @since 0.0.0
 * @category models
 */
export class Int64 extends Schema.TaggedClass<Int64, { readonly Int64: unique symbol }>()("Int64", {}) {}

/**
 * @since 0.0.0
 * @category models
 */
export class Float32 extends Schema.TaggedClass<Float32, { readonly Float32: unique symbol }>()("Float32", {}) {}

/**
 * @since 0.0.0
 * @category models
 */
export class Float64 extends Schema.TaggedClass<Float64, { readonly Float64: unique symbol }>()("Float64", {}) {}

/**
 * A string of Unicode text.
 *
 * @since 0.0.0
 * @category models
 */
export class String extends Schema.TaggedClass<String, { readonly String: unique symbol }>()("String", {}) {}

const suspendType = Schema.suspend((): Schema.Schema<Type> => Type)

/**
 * A sequence of exactly `length` elements, such as Rust's `[f32; 4]`.
 *
 * @since 0.0.0
 * @category models
 */
export class Array extends Schema.TaggedClass<Array, { readonly Array: unique symbol }>()("Array", {
  element: suspendType,
  length: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
}) {}

/**
 * A growable sequence, such as Rust's `Vec<T>`.
 *
 * @since 0.0.0
 * @category models
 */
export class List extends Schema.TaggedClass<List, { readonly List: unique symbol }>()("List", {
  element: suspendType
}) {}

/**
 * A value that may be absent.
 *
 * @since 0.0.0
 * @category models
 */
export class Optional extends Schema.TaggedClass<Optional, { readonly Optional: unique symbol }>()("Optional", {
  element: suspendType
}) {}

/**
 * A function from `parameters` to `result`.
 *
 * @since 0.0.0
 * @category models
 */
export class Function extends Schema.TaggedClass<Function, { readonly Function: unique symbol }>()("Function", {
  parameters: Schema.Array(suspendType),
  result: suspendType
}) {}

/**
 * Any abstract type.
 *
 * @since 0.0.0
 * @category models
 */
export type Type = Bool | Int32 | UInt32 | Int64 | Float32 | Float64 | String | Array | List | Optional | Function

/**
 * @since 0.0.0
 * @category models
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  Bool,
  Int32,
  UInt32,
  Int64,
  Float32,
  Float64,
  String,
  Array,
  List,
  Optional,
  Function
])

/**
 * The types whose values are numbers.
 *
 * @since 0.0.0
 * @category models
 */
export type Numeric = Int32 | UInt32 | Int64 | Float32 | Float64

/**
 * The types an operation can iterate over.
 *
 * @since 0.0.0
 * @category models
 */
export type Sequence = Array | List

/**
 * @since 0.0.0
 * @category constructors
 */
export const bool: Bool = Bool.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const int32: Int32 = Int32.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const uint32: UInt32 = UInt32.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const int64: Int64 = Int64.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const float32: Float32 = Float32.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const float64: Float64 = Float64.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const string: String = String.make({})

/**
 * @since 0.0.0
 * @category constructors
 */
export const array = (element: Type, length: number): Array => Array.make({ element, length })

/**
 * @since 0.0.0
 * @category constructors
 */
export const list = (element: Type): List => List.make({ element })

/**
 * @since 0.0.0
 * @category constructors
 */
export const optional = (element: Type): Optional => Optional.make({ element })

/**
 * @since 0.0.0
 * @category constructors
 */
export const fn = (parameters: ReadonlyArray<Type>, result: Type): Function => Function.make({ parameters, result })

/**
 * Whether values of `type` are plain numbers or booleans, which every
 * language copies rather than shares (Rust's `Copy`).
 *
 * @since 0.0.0
 * @category predicates
 */
export const isScalar = (type: Type): boolean =>
  !Arr.contains(["String", "Array", "List", "Optional", "Function"], type._tag)

/**
 * Whether `type` is a sequence an operation can iterate over.
 *
 * @since 0.0.0
 * @category predicates
 */
export const isSequence = (type: Type): type is Sequence => P.isTagged(type, "Array") || P.isTagged(type, "List")
