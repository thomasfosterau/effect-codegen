/**
 * The Rust syntax tree, modelled on the `syn` crate: one node per `syn`
 * type, named as `syn` names it. The nodes are mutually recursive (types hold
 * expressions, expressions hold items), so they share this module.
 *
 * @see https://docs.rs/syn
 * @since 0.0.0
 */
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Schema from "effect/Schema"
import { Ident } from "./Ident.ts"

// ---------------------------------------------------------------------------
// Lifetimes and paths
// ---------------------------------------------------------------------------

/**
 * A lifetime such as `'a`, `'static` or the elided `'_`. A keyword name is
 * written raw (`'r#fn`); `'self` and the like can't be written at all, so
 * `Ident.make` refuses them.
 *
 * @since 0.0.0
 * @category lifetimes
 */
export class Lifetime extends Schema.TaggedClass<Lifetime, { readonly Lifetime: unique symbol }>()("Lifetime", {
  ident: Schema.Union([Ident, Schema.Literals(["static", "_"])])
}) {}

/**
 * The keywords that may begin a path in place of an identifier, such as
 * `crate::model` or `super::Foo`.
 *
 * @since 0.0.0
 * @category paths
 */
export const PathKeyword = Schema.Literals(["self", "Self", "super", "crate"])

/**
 * @since 0.0.0
 * @category paths
 */
export type PathKeyword = typeof PathKeyword.Type

/**
 * One `::`-separated segment of a {@link Path}, with its generic arguments:
 * `Vec<T>` (written `Vec::<T>` in expressions) or `Fn(A) -> B`.
 *
 * @since 0.0.0
 * @category paths
 */
export class PathSegment extends Schema.TaggedClass<PathSegment, { readonly PathSegment: unique symbol }>()(
  "PathSegment",
  {
    ident: Schema.Union([Ident, PathKeyword]),
    arguments: Schema.optionalKey(Schema.suspend((): Schema.Schema<PathArguments> => PathArguments))
  }
) {}

/**
 * A path such as `std::collections::HashMap`, or `::core::mem` with a
 * leading `::`.
 *
 * @since 0.0.0
 * @category paths
 */
export class Path extends Schema.TaggedClass<Path, { readonly Path: unique symbol }>()("Path", {
  leadingColon: Schema.Boolean,
  segments: Schema.NonEmptyArray(PathSegment)
}) {}

// ---------------------------------------------------------------------------
// Literals
// ---------------------------------------------------------------------------

/**
 * Prefer a raw literal (`r#"…"#`). A preference, not a promise: the printer
 * falls back to an escaped literal when the value can't be written raw, such
 * as one containing a carriage return.
 */
const raw = Schema.optionalKey(Schema.Boolean)

const Byte = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 }))

/**
 * A string literal: `"…"`, or `r"…"` when `raw` and the value allows.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitStr extends Schema.TaggedClass<LitStr, { readonly LitStr: unique symbol }>()("LitStr", {
  value: Literal.StringLiteral,
  raw
}) {}

/**
 * A byte string literal: `b"…"`, or `br"…"` when `raw` and the bytes allow.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitByteStr extends Schema.TaggedClass<LitByteStr, { readonly LitByteStr: unique symbol }>()("LitByteStr", {
  value: Schema.Array(Byte),
  raw
}) {}

/**
 * A C string literal: `c"…"`, or `cr"…"` when `raw` and the value allows. It
 * can't contain a NUL, which would end the string early.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitCStr extends Schema.TaggedClass<LitCStr, { readonly LitCStr: unique symbol }>()("LitCStr", {
  value: Literal.StringLiteral.check(
    Schema.makeFilter((lit) => !lit.value.includes("\0") || "a C string literal can't contain a NUL", {
      identifier: "NulFree",
      title: "NUL-free string",
      description: "a string with no NUL characters"
    })
  ),
  raw
}) {}

/**
 * A byte literal: `b'a'`.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitByte extends Schema.TaggedClass<LitByte, { readonly LitByte: unique symbol }>()("LitByte", {
  value: Byte
}) {}

/**
 * A character literal: `'a'`.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitChar extends Schema.TaggedClass<LitChar, { readonly LitChar: unique symbol }>()("LitChar", {
  value: Literal.CharLiteral
}) {}

/**
 * The suffixes that give an integer literal its type, as in `1u8`.
 *
 * @since 0.0.0
 * @category literals
 */
export const IntSuffix = Schema.Literals([
  "i8",
  "i16",
  "i32",
  "i64",
  "i128",
  "isize",
  "u8",
  "u16",
  "u32",
  "u64",
  "u128",
  "usize"
])

/**
 * @since 0.0.0
 * @category literals
 */
export type IntSuffix = typeof IntSuffix.Type

/**
 * An integer literal such as `42`, `0xFFu8` or `0b1010`. Rust has no negative
 * literals: `-1` is negation applied to `1`, so the value can't be negative.
 * Whether it fits its type is the compiler's check, not the parser's.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitInt extends Schema.TaggedClass<LitInt, { readonly LitInt: unique symbol }>()("LitInt", {
  value: Literal.IntegerLiteral.check(
    Schema.makeFilter((lit) => lit.value >= 0n || "a Rust integer literal can't be negative; negate it instead", {
      identifier: "NonNegativeInteger",
      title: "non-negative integer",
      description: "an integer of zero or more"
    })
  ),
  base: Schema.optionalKey(Schema.Literals(["decimal", "hex", "octal", "binary"])),
  suffix: Schema.optionalKey(IntSuffix)
}) {}

/**
 * The suffixes that give a float literal its type, as in `1.5f32`.
 *
 * @since 0.0.0
 * @category literals
 */
export const FloatSuffix = Schema.Literals(["f32", "f64"])

/**
 * @since 0.0.0
 * @category literals
 */
export type FloatSuffix = typeof FloatSuffix.Type

/**
 * A float literal such as `1.5` or `2.0e-7f32`. Like {@link LitInt}, the
 * value can't be negative (`-0.0` included).
 *
 * @since 0.0.0
 * @category literals
 */
export class LitFloat extends Schema.TaggedClass<LitFloat, { readonly LitFloat: unique symbol }>()("LitFloat", {
  value: Literal.FloatLiteral.check(
    Schema.makeFilter(
      (lit) =>
        (lit.value >= 0 && !Object.is(lit.value, -0)) || "a Rust float literal can't be negative; negate it instead",
      { identifier: "NonNegativeFloat", title: "non-negative float", description: "a float of positive zero or more" }
    )
  ),
  suffix: Schema.optionalKey(FloatSuffix)
}) {}

/**
 * `true` or `false`.
 *
 * @since 0.0.0
 * @category literals
 */
export class LitBool extends Schema.TaggedClass<LitBool, { readonly LitBool: unique symbol }>()("LitBool", {
  value: Schema.Boolean
}) {}

/**
 * Any literal.
 *
 * @since 0.0.0
 * @category literals
 */
export const Lit = Schema.Union([LitStr, LitByteStr, LitCStr, LitByte, LitChar, LitInt, LitFloat, LitBool])

/**
 * @since 0.0.0
 * @category literals
 */
export type Lit = typeof Lit.Type

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

/**
 * A literal expression: `1`, `"text"`, `true`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprLit extends Schema.TaggedClass<ExprLit, { readonly ExprLit: unique symbol }>()("ExprLit", {
  lit: Lit
}) {}

/**
 * A path expression: a variable, constant or function such as `x`,
 * `std::f64::consts::PI` or `Vec::<u8>::new`, optionally through a
 * qualified self type (`<T as Default>::default`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprPath extends Schema.TaggedClass<ExprPath, { readonly ExprPath: unique symbol }>()("ExprPath", {
  qself: Schema.optionalKey(Schema.suspend((): Schema.Schema<QSelf> => QSelf)),
  path: Path
}) {}

/**
 * Any expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export type Expr = ExprLit | ExprPath

/**
 * @since 0.0.0
 * @category expressions
 */
export const Expr: Schema.Schema<Expr> = Schema.Union([ExprLit, ExprPath])

// ---------------------------------------------------------------------------
// Generic arguments
// ---------------------------------------------------------------------------

const suspendType = Schema.suspend((): Schema.Schema<Type> => Type)
const suspendBound = Schema.suspend((): Schema.Schema<TypeParamBound> => TypeParamBound)

/**
 * An associated type binding in generic arguments: `Item = u8` in
 * `Iterator<Item = u8>`, or `Item<'a> = &'a u8` with its own arguments.
 *
 * @since 0.0.0
 * @category generic arguments
 */
export class AssocType extends Schema.TaggedClass<AssocType, { readonly AssocType: unique symbol }>()("AssocType", {
  ident: Ident,
  generics: Schema.optionalKey(
    Schema.suspend((): Schema.Schema<AngleBracketedGenericArguments> => AngleBracketedGenericArguments)
  ),
  ty: suspendType
}) {}

/**
 * An associated constant binding: `N = 3` in `Trait<N = 3>`.
 *
 * @since 0.0.0
 * @category generic arguments
 */
export class AssocConst extends Schema.TaggedClass<AssocConst, { readonly AssocConst: unique symbol }>()("AssocConst", {
  ident: Ident,
  value: Expr
}) {}

/**
 * Bounds on an associated type: `Item: Display` in `Iterator<Item: Display>`.
 *
 * @since 0.0.0
 * @category generic arguments
 */
export class Constraint extends Schema.TaggedClass<Constraint, { readonly Constraint: unique symbol }>()("Constraint", {
  ident: Ident,
  bounds: Schema.NonEmptyArray(suspendBound)
}) {}

/**
 * A const generic argument: `3` or `N` in `[T; N]`-style generics. Anything
 * other than a literal or a single-segment path is braced (`{ N + 1 }`).
 *
 * @since 0.0.0
 * @category generic arguments
 */
export class GenericConst extends Schema.TaggedClass<GenericConst, { readonly GenericConst: unique symbol }>()(
  "GenericConst",
  {
    expr: Expr
  }
) {}

/**
 * One argument between `<` and `>`: a lifetime, a type, a const, or a
 * binding or constraint on an associated item. `syn` keeps lifetimes and
 * types as bare variants; here they are the `Lifetime` and type nodes
 * themselves.
 *
 * @since 0.0.0
 * @category generic arguments
 */
export type GenericArgument = Lifetime | Type | GenericConst | AssocType | AssocConst | Constraint

/**
 * @since 0.0.0
 * @category generic arguments
 */
export const GenericArgument: Schema.Schema<GenericArgument> = Schema.Union([
  Lifetime,
  suspendType,
  GenericConst,
  AssocType,
  AssocConst,
  Constraint
])

/**
 * `<'a, T, Item = u8>`. A path written with these in an expression gets a
 * turbofish (`::<`).
 *
 * @since 0.0.0
 * @category generic arguments
 */
export class AngleBracketedGenericArguments extends Schema.TaggedClass<
  AngleBracketedGenericArguments,
  { readonly AngleBracketedGenericArguments: unique symbol }
>()("AngleBracketedGenericArguments", {
  args: Schema.NonEmptyArray(GenericArgument)
}) {}

/**
 * `(A, B) -> C`, the arguments of the `Fn` traits.
 *
 * @since 0.0.0
 * @category generic arguments
 */
export class ParenthesizedGenericArguments extends Schema.TaggedClass<
  ParenthesizedGenericArguments,
  { readonly ParenthesizedGenericArguments: unique symbol }
>()("ParenthesizedGenericArguments", {
  inputs: Schema.Array(suspendType),
  output: Schema.optionalKey(suspendType)
}) {}

/**
 * A path segment's arguments.
 *
 * @since 0.0.0
 * @category generic arguments
 */
export type PathArguments = AngleBracketedGenericArguments | ParenthesizedGenericArguments

/**
 * @since 0.0.0
 * @category generic arguments
 */
export const PathArguments: Schema.Schema<PathArguments> = Schema.Union([
  AngleBracketedGenericArguments,
  ParenthesizedGenericArguments
])

/**
 * The qualified self type of a path: `<T as Trait>` in
 * `<T as Trait>::Output`, or `<T>` alone in `<[u8]>::len`.
 *
 * @since 0.0.0
 * @category paths
 */
export class QSelf extends Schema.TaggedClass<QSelf, { readonly QSelf: unique symbol }>()("QSelf", {
  ty: suspendType,
  trait: Schema.optionalKey(Path)
}) {}

// ---------------------------------------------------------------------------
// Bounds and generics
// ---------------------------------------------------------------------------

/**
 * `for<'a, 'b>`, the higher-ranked lifetimes of a bound or function pointer.
 *
 * @since 0.0.0
 * @category generics
 */
export class BoundLifetimes extends Schema.TaggedClass<BoundLifetimes, { readonly BoundLifetimes: unique symbol }>()(
  "BoundLifetimes",
  {
    lifetimes: Schema.Array(Schema.suspend((): Schema.Schema<LifetimeParam> => LifetimeParam))
  }
) {}

/**
 * A trait bound: `Clone`, `?Sized`, `for<'a> Fn(&'a T)`, or `const Trait`
 * style modifiers left out as they are unstable.
 *
 * @since 0.0.0
 * @category generics
 */
export class TraitBound extends Schema.TaggedClass<TraitBound, { readonly TraitBound: unique symbol }>()("TraitBound", {
  maybe: Schema.optionalKey(Schema.Boolean),
  lifetimes: Schema.optionalKey(BoundLifetimes),
  path: Path
}) {}

/**
 * `use<'a, T>`, the precise capturing bound of an `impl Trait` (Rust 2024).
 *
 * @since 0.0.0
 * @category generics
 */
export class PreciseCapture extends Schema.TaggedClass<PreciseCapture, { readonly PreciseCapture: unique symbol }>()(
  "PreciseCapture",
  {
    params: Schema.Array(Schema.Union([Lifetime, Ident]))
  }
) {}

/**
 * A bound on a type parameter or in `impl`/`dyn`: a trait, a lifetime
 * (`'a`), or a precise capture.
 *
 * @since 0.0.0
 * @category generics
 */
export type TypeParamBound = TraitBound | Lifetime | PreciseCapture

/**
 * @since 0.0.0
 * @category generics
 */
export const TypeParamBound: Schema.Schema<TypeParamBound> = Schema.Union([TraitBound, Lifetime, PreciseCapture])

/**
 * A lifetime parameter: `'a` or `'a: 'b + 'c`.
 *
 * @since 0.0.0
 * @category generics
 */
export class LifetimeParam extends Schema.TaggedClass<LifetimeParam, { readonly LifetimeParam: unique symbol }>()(
  "LifetimeParam",
  {
    lifetime: Lifetime,
    bounds: Schema.Array(Lifetime)
  }
) {}

/**
 * A type parameter: `T`, `T: Clone + 'a` or `T = String`.
 *
 * @since 0.0.0
 * @category generics
 */
export class TypeParam extends Schema.TaggedClass<TypeParam, { readonly TypeParam: unique symbol }>()("TypeParam", {
  ident: Ident,
  bounds: Schema.Array(suspendBound),
  default: Schema.optionalKey(suspendType)
}) {}

/**
 * A const parameter: `const N: usize` or `const N: usize = 3`.
 *
 * @since 0.0.0
 * @category generics
 */
export class ConstParam extends Schema.TaggedClass<ConstParam, { readonly ConstParam: unique symbol }>()("ConstParam", {
  ident: Ident,
  ty: suspendType,
  default: Schema.optionalKey(Expr)
}) {}

/**
 * Any generic parameter.
 *
 * @since 0.0.0
 * @category generics
 */
export const GenericParam = Schema.Union([LifetimeParam, TypeParam, ConstParam])

/**
 * @since 0.0.0
 * @category generics
 */
export type GenericParam = typeof GenericParam.Type

/**
 * A `where` predicate on a lifetime: `'a: 'b`.
 *
 * @since 0.0.0
 * @category generics
 */
export class PredicateLifetime extends Schema.TaggedClass<
  PredicateLifetime,
  { readonly PredicateLifetime: unique symbol }
>()("PredicateLifetime", {
  lifetime: Lifetime,
  bounds: Schema.NonEmptyArray(Lifetime)
}) {}

/**
 * A `where` predicate on a type: `T: Clone`, `for<'a> &'a T: IntoIterator`.
 *
 * @since 0.0.0
 * @category generics
 */
export class PredicateType extends Schema.TaggedClass<PredicateType, { readonly PredicateType: unique symbol }>()(
  "PredicateType",
  {
    lifetimes: Schema.optionalKey(BoundLifetimes),
    boundedTy: suspendType,
    bounds: Schema.NonEmptyArray(suspendBound)
  }
) {}

/**
 * Any `where` predicate.
 *
 * @since 0.0.0
 * @category generics
 */
export const WherePredicate = Schema.Union([PredicateLifetime, PredicateType])

/**
 * @since 0.0.0
 * @category generics
 */
export type WherePredicate = typeof WherePredicate.Type

/**
 * A declaration's generics: the parameters between `<` and `>`, and the
 * predicates of its `where` clause.
 *
 * @since 0.0.0
 * @category generics
 */
export class Generics extends Schema.TaggedClass<Generics, { readonly Generics: unique symbol }>()("Generics", {
  params: Schema.Array(GenericParam),
  whereClause: Schema.Array(WherePredicate)
}) {}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * `[T; N]`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeArray extends Schema.TaggedClass<TypeArray, { readonly TypeArray: unique symbol }>()("TypeArray", {
  elem: suspendType,
  len: Expr
}) {}

/**
 * A function pointer argument: a type, optionally named (`x: u8`, `_: u8`).
 *
 * @since 0.0.0
 * @category types
 */
export class BareFnArg extends Schema.TaggedClass<BareFnArg, { readonly BareFnArg: unique symbol }>()("BareFnArg", {
  name: Schema.optionalKey(Schema.Union([Ident, Schema.Literal("_")])),
  ty: suspendType
}) {}

/**
 * A function pointer: `fn(u8) -> bool`, `unsafe extern "C" fn()`,
 * `for<'a> fn(&'a str)`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeBareFn extends Schema.TaggedClass<TypeBareFn, { readonly TypeBareFn: unique symbol }>()("TypeBareFn", {
  lifetimes: Schema.optionalKey(BoundLifetimes),
  unsafety: Schema.optionalKey(Schema.Boolean),
  abi: Schema.optionalKey(LitStr),
  inputs: Schema.Array(BareFnArg),
  variadic: Schema.optionalKey(Schema.Boolean),
  output: Schema.optionalKey(suspendType)
}) {}

/**
 * `impl Trait + 'a`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeImplTrait extends Schema.TaggedClass<TypeImplTrait, { readonly TypeImplTrait: unique symbol }>()(
  "TypeImplTrait",
  {
    bounds: Schema.NonEmptyArray(suspendBound)
  }
) {}

/**
 * `_`, a type the compiler infers.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeInfer extends Schema.TaggedClass<TypeInfer, { readonly TypeInfer: unique symbol }>()(
  "TypeInfer",
  {}
) {}

/**
 * `!`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeNever extends Schema.TaggedClass<TypeNever, { readonly TypeNever: unique symbol }>()(
  "TypeNever",
  {}
) {}

/**
 * A path type: `u8`, `Vec<T>`, `<T as Iterator>::Item`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypePath extends Schema.TaggedClass<TypePath, { readonly TypePath: unique symbol }>()("TypePath", {
  qself: Schema.optionalKey(QSelf),
  path: Path
}) {}

/**
 * A raw pointer: `*const T` or `*mut T`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypePtr extends Schema.TaggedClass<TypePtr, { readonly TypePtr: unique symbol }>()("TypePtr", {
  mutable: Schema.Boolean,
  elem: suspendType
}) {}

/**
 * A reference: `&T`, `&'a mut T`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeReference extends Schema.TaggedClass<TypeReference, { readonly TypeReference: unique symbol }>()(
  "TypeReference",
  {
    lifetime: Schema.optionalKey(Lifetime),
    mutable: Schema.Boolean,
    elem: suspendType
  }
) {}

/**
 * `[T]`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeSlice extends Schema.TaggedClass<TypeSlice, { readonly TypeSlice: unique symbol }>()("TypeSlice", {
  elem: suspendType
}) {}

/**
 * `dyn Trait + Send + 'a`. Rust 2021 and later require the `dyn`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeTraitObject extends Schema.TaggedClass<TypeTraitObject, { readonly TypeTraitObject: unique symbol }>()(
  "TypeTraitObject",
  {
    bounds: Schema.NonEmptyArray(suspendBound)
  }
) {}

/**
 * A tuple: `()`, `(T,)`, `(A, B)`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeTuple extends Schema.TaggedClass<TypeTuple, { readonly TypeTuple: unique symbol }>()("TypeTuple", {
  elems: Schema.Array(suspendType)
}) {}

/**
 * Any type. There is no parenthesised-type node: the printer adds the
 * parentheses the grammar needs, such as `&(dyn A + B)`.
 *
 * @since 0.0.0
 * @category types
 */
export type Type =
  | TypeArray
  | TypeBareFn
  | TypeImplTrait
  | TypeInfer
  | TypeNever
  | TypePath
  | TypePtr
  | TypeReference
  | TypeSlice
  | TypeTraitObject
  | TypeTuple

/**
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  TypeArray,
  TypeBareFn,
  TypeImplTrait,
  TypeInfer,
  TypeNever,
  TypePath,
  TypePtr,
  TypeReference,
  TypeSlice,
  TypeTraitObject,
  TypeTuple
])
