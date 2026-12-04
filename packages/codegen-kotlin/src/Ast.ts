/**
 * The Kotlin syntax tree, following the grammar in the Kotlin specification
 * with nodes named after the compiler's PSI where practical. The nodes are
 * mutually recursive (types hold annotations, expressions hold types and
 * declarations), so they share this module.
 *
 * @see https://kotlinlang.org/spec/syntax-and-grammar.html
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Schema from "effect/Schema"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * One segment of a {@link UserType}: a name and its type arguments, such as
 * `Map<K, V>` in `kotlin.collections.Map<K, V>`.
 *
 * @since 0.0.0
 * @category types
 */
export class SimpleUserType extends Schema.TaggedClass<SimpleUserType, { readonly SimpleUserType: unique symbol }>()(
  "SimpleUserType",
  {
    name: Identifier.Identifier,
    typeArguments: Schema.Array(Schema.suspend((): Schema.Schema<TypeArgument> => TypeArgument))
  }
) {}

/**
 * A named type, possibly qualified: `String`, `List<Int>`,
 * `Map.Entry<K, V>`.
 *
 * @since 0.0.0
 * @category types
 */
export class UserType extends Schema.TaggedClass<UserType, { readonly UserType: unique symbol }>()("UserType", {
  segments: Schema.NonEmptyArray(SimpleUserType)
}) {}

/**
 * An annotation, such as `@Composable` or `@kotlin.jvm.JvmName`. Arguments
 * come with expressions.
 *
 * @since 0.0.0
 * @category annotations
 */
export class Annotation extends Schema.TaggedClass<Annotation, { readonly Annotation: unique symbol }>()("Annotation", {
  type: UserType
}) {}

/**
 * A nullable type, `T?`. The printer parenthesises a function, annotated or
 * definitely non-nullable type inside it: `(() -> Unit)?`.
 *
 * @since 0.0.0
 * @category types
 */
export class NullableType extends Schema.TaggedClass<NullableType, { readonly NullableType: unique symbol }>()(
  "NullableType",
  {
    type: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * A function type's parameter: a type, optionally named (`(index: Int) ->
 * Unit`).
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionTypeParameter extends Schema.TaggedClass<
  FunctionTypeParameter,
  { readonly FunctionTypeParameter: unique symbol }
>()("FunctionTypeParameter", {
  name: Schema.optionalKey(Identifier.Identifier),
  type: Schema.suspend((): Schema.Schema<Type> => Type)
}) {}

/**
 * A function type: `(A, B) -> R`, with a receiver `T.() -> R`, and
 * `suspend` when `isSuspend`.
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionType extends Schema.TaggedClass<FunctionType, { readonly FunctionType: unique symbol }>()(
  "FunctionType",
  {
    receiver: Schema.optionalKey(Schema.suspend((): Schema.Schema<Type> => Type)),
    parameters: Schema.Array(FunctionTypeParameter),
    returnType: Schema.suspend((): Schema.Schema<Type> => Type),
    isSuspend: Schema.Boolean
  }
) {}

/**
 * A type with annotations, such as `@Composable () -> Unit`.
 *
 * @since 0.0.0
 * @category types
 */
export class AnnotatedType extends Schema.TaggedClass<AnnotatedType, { readonly AnnotatedType: unique symbol }>()(
  "AnnotatedType",
  {
    annotations: Schema.NonEmptyArray(Annotation),
    type: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * A definitely non-nullable type, `T & Any`, for a type parameter `T`.
 *
 * @since 0.0.0
 * @category types
 */
export class DefinitelyNonNullableType extends Schema.TaggedClass<
  DefinitelyNonNullableType,
  { readonly DefinitelyNonNullableType: unique symbol }
>()("DefinitelyNonNullableType", {
  type: UserType
}) {}

/**
 * Any type.
 *
 * @since 0.0.0
 * @category types
 */
export type Type = UserType | NullableType | FunctionType | AnnotatedType | DefinitelyNonNullableType

/**
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  UserType,
  NullableType,
  FunctionType,
  AnnotatedType,
  DefinitelyNonNullableType
])

/**
 * Use-site variance: `out` for a type that is only produced, `in` for one
 * that is only consumed.
 *
 * @since 0.0.0
 * @category types
 */
export const Variance = Schema.Literals(["invariant", "in", "out"])

/**
 * @since 0.0.0
 * @category types
 */
export type Variance = typeof Variance.Type

/**
 * A type argument with its variance: `T`, `out T` or `in T`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeProjection extends Schema.TaggedClass<TypeProjection, { readonly TypeProjection: unique symbol }>()(
  "TypeProjection",
  {
    variance: Variance,
    type: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * The star projection, `*`.
 *
 * @since 0.0.0
 * @category types
 */
export class StarProjection extends Schema.TaggedClass<StarProjection, { readonly StarProjection: unique symbol }>()(
  "StarProjection",
  {}
) {}

/**
 * A type argument.
 *
 * @since 0.0.0
 * @category types
 */
export type TypeArgument = TypeProjection | StarProjection

/**
 * @since 0.0.0
 * @category types
 */
export const TypeArgument: Schema.Schema<TypeArgument> = Schema.Union([TypeProjection, StarProjection])

// ---------------------------------------------------------------------------
// Type parameters
// ---------------------------------------------------------------------------

/**
 * A declaration's type parameter, such as `out T : Any` or `reified R`.
 * Further bounds go in {@link TypeConstraint}s.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeParameter extends Schema.TaggedClass<TypeParameter, { readonly TypeParameter: unique symbol }>()(
  "TypeParameter",
  {
    annotations: Schema.Array(Annotation),
    isReified: Schema.Boolean,
    variance: Variance,
    name: Identifier.Identifier,
    bound: Schema.optionalKey(Type)
  }
) {}

/**
 * A bound in a `where` clause: `T : Comparable<T>`.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeConstraint extends Schema.TaggedClass<TypeConstraint, { readonly TypeConstraint: unique symbol }>()(
  "TypeConstraint",
  {
    annotations: Schema.Array(Annotation),
    name: Identifier.Identifier,
    bound: Type
  }
) {}
