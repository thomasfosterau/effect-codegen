/**
 * The Rust syntax tree, modelled on the `syn` crate: one node per `syn`
 * type, named as `syn` names it. The nodes are mutually recursive (types hold
 * expressions, expressions hold items), so they share this module.
 *
 * @see https://docs.rs/syn
 * @since 0.0.0
 */
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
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
// Literal and path expressions (the rest follow the types)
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

const suspendExpr = Schema.suspend((): Schema.Schema<Expr> => Expr)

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
  value: suspendExpr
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
    expr: suspendExpr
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
  default: Schema.optionalKey(suspendExpr)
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
  len: suspendExpr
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

// ---------------------------------------------------------------------------
// Macros
// ---------------------------------------------------------------------------

/**
 * A macro invocation: `println!("{}", x)`, `vec![1, 2]`, `thread_local! { … }`.
 * The tokens pass through as written, unchecked, so they must be valid Rust
 * tokens with balanced delimiters.
 *
 * @since 0.0.0
 * @category macros
 */
export class Macro extends Schema.TaggedClass<Macro, { readonly Macro: unique symbol }>()("Macro", {
  path: Path,
  delimiter: Schema.Literals(["paren", "bracket", "brace"]),
  tokens: Schema.String
}) {}

// ---------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------

const suspendPat = Schema.suspend((): Schema.Schema<Pat> => Pat)

/**
 * A negative number in a pattern: `-1`, `-0.5`. Rust has no negative
 * literals, but patterns accept a `-` before a numeric one.
 *
 * @since 0.0.0
 * @category patterns
 */
export class NegativeLit extends Schema.TaggedClass<NegativeLit, { readonly NegativeLit: unique symbol }>()(
  "NegativeLit",
  {
    lit: Schema.Union([LitInt, LitFloat])
  }
) {}

/**
 * A binding: `x`, `mut x`, `ref mut x`, `x @ 1..=5`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatIdent extends Schema.TaggedClass<PatIdent, { readonly PatIdent: unique symbol }>()("PatIdent", {
  byRef: Schema.optionalKey(Schema.Boolean),
  mutable: Schema.optionalKey(Schema.Boolean),
  ident: Ident,
  subpat: Schema.optionalKey(suspendPat)
}) {}

/**
 * A literal pattern: `1`, `"text"`, `-1`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatLit extends Schema.TaggedClass<PatLit, { readonly PatLit: unique symbol }>()("PatLit", {
  lit: Schema.Union([Lit, NegativeLit])
}) {}

/**
 * A macro in pattern position.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatMacro extends Schema.TaggedClass<PatMacro, { readonly PatMacro: unique symbol }>()("PatMacro", {
  mac: Macro
}) {}

/**
 * An or-pattern: `A | B | C`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatOr extends Schema.TaggedClass<PatOr, { readonly PatOr: unique symbol }>()("PatOr", {
  cases: Schema.NonEmptyArray(suspendPat)
}) {}

/**
 * A path pattern: a unit struct, unit variant or constant, such as `None`
 * or `Ordering::Less`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatPath extends Schema.TaggedClass<PatPath, { readonly PatPath: unique symbol }>()("PatPath", {
  qself: Schema.optionalKey(QSelf),
  path: Path
}) {}

/**
 * One end of a range pattern: a literal, a negative number or a constant.
 *
 * @since 0.0.0
 * @category patterns
 */
export const RangeBound = Schema.Union([Lit, NegativeLit, Path])

/**
 * @since 0.0.0
 * @category patterns
 */
export type RangeBound = typeof RangeBound.Type

/**
 * A range pattern: `0..=9`, `'a'..='z'`, `0..10`, `5..` or `..=5`.
 * `inclusive` makes the end inclusive (`..=`), so it only applies with an
 * end. Give at least one end: with neither it prints as `..`, a rest
 * pattern.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatRange extends Schema.TaggedClass<PatRange, { readonly PatRange: unique symbol }>()("PatRange", {
  start: Schema.optionalKey(RangeBound),
  end: Schema.optionalKey(RangeBound),
  inclusive: Schema.optionalKey(Schema.Boolean)
}) {}

/**
 * A reference pattern: `&x`, `&mut x`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatReference extends Schema.TaggedClass<PatReference, { readonly PatReference: unique symbol }>()(
  "PatReference",
  {
    mutable: Schema.Boolean,
    pat: suspendPat
  }
) {}

/**
 * `..`, the rest of a tuple or slice pattern.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatRest extends Schema.TaggedClass<PatRest, { readonly PatRest: unique symbol }>()("PatRest", {}) {}

/**
 * A slice pattern: `[first, .., last]`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatSlice extends Schema.TaggedClass<PatSlice, { readonly PatSlice: unique symbol }>()("PatSlice", {
  elems: Schema.Array(suspendPat)
}) {}

/**
 * A field's name in a struct pattern or literal: an identifier, or a tuple
 * index such as `0`.
 *
 * @since 0.0.0
 * @category patterns
 */
export const Member = Schema.Union([Ident, Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))])

/**
 * @since 0.0.0
 * @category patterns
 */
export type Member = typeof Member.Type

/**
 * One field of a struct pattern. Printed shorthand (`x`, `ref mut x`) when
 * the pattern binds a name equal to the field's.
 *
 * @since 0.0.0
 * @category patterns
 */
export class FieldPat extends Schema.TaggedClass<FieldPat, { readonly FieldPat: unique symbol }>()("FieldPat", {
  member: Member,
  pat: suspendPat
}) {}

/**
 * A struct pattern: `Point { x, y: 0, .. }`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatStruct extends Schema.TaggedClass<PatStruct, { readonly PatStruct: unique symbol }>()("PatStruct", {
  qself: Schema.optionalKey(QSelf),
  path: Path,
  fields: Schema.Array(FieldPat),
  rest: Schema.optionalKey(Schema.Boolean)
}) {}

/**
 * A tuple pattern: `(a, b)`, `(a,)`, `()`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatTuple extends Schema.TaggedClass<PatTuple, { readonly PatTuple: unique symbol }>()("PatTuple", {
  elems: Schema.Array(suspendPat)
}) {}

/**
 * A tuple struct or variant pattern: `Some(x)`, `Rgb(r, _, _)`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatTupleStruct extends Schema.TaggedClass<PatTupleStruct, { readonly PatTupleStruct: unique symbol }>()(
  "PatTupleStruct",
  {
    qself: Schema.optionalKey(QSelf),
    path: Path,
    elems: Schema.Array(suspendPat)
  }
) {}

/**
 * `_`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class PatWild extends Schema.TaggedClass<PatWild, { readonly PatWild: unique symbol }>()("PatWild", {}) {}

/**
 * Any pattern. There is no parenthesised-pattern node: the printer adds the
 * parentheses the grammar needs, such as `&(0..=9)`.
 *
 * @since 0.0.0
 * @category patterns
 */
export type Pat =
  | PatIdent
  | PatLit
  | PatMacro
  | PatOr
  | PatPath
  | PatRange
  | PatReference
  | PatRest
  | PatSlice
  | PatStruct
  | PatTuple
  | PatTupleStruct
  | PatWild

/**
 * @since 0.0.0
 * @category patterns
 */
export const Pat: Schema.Schema<Pat> = Schema.Union([
  PatIdent,
  PatLit,
  PatMacro,
  PatOr,
  PatPath,
  PatRange,
  PatReference,
  PatRest,
  PatSlice,
  PatStruct,
  PatTuple,
  PatTupleStruct,
  PatWild
])

// ---------------------------------------------------------------------------
// Statements and blocks
// ---------------------------------------------------------------------------

const suspendBlock = Schema.suspend((): Schema.Schema<Block> => Block)

/**
 * A `let` initialiser, with the `else` block of a `let … else`.
 *
 * @since 0.0.0
 * @category statements
 */
export class LocalInit extends Schema.TaggedClass<LocalInit, { readonly LocalInit: unique symbol }>()("LocalInit", {
  expr: suspendExpr,
  diverge: Schema.optionalKey(suspendBlock)
}) {}

/**
 * A `let` statement: `let x: u8 = 1;`, `let Some(x) = y else { return };`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Local extends Schema.TaggedClass<Local, { readonly Local: unique symbol }>()("Local", {
  pat: suspendPat,
  ty: Schema.optionalKey(Type),
  init: Schema.optionalKey(LocalInit),
  ...Trivia.fields
}) {}

/**
 * An expression statement. With `semi`, its value is discarded (`f();`);
 * without, the last one in a block is the block's value. The printer adds
 * the `;` that a non-block expression needs anywhere but last.
 *
 * @since 0.0.0
 * @category statements
 */
export class StmtExpr extends Schema.TaggedClass<StmtExpr, { readonly StmtExpr: unique symbol }>()("StmtExpr", {
  expr: suspendExpr,
  semi: Schema.Boolean,
  ...Trivia.fields
}) {}

/**
 * A macro statement: `println!("hi");`. Brace-delimited macros take no `;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class StmtMacro extends Schema.TaggedClass<StmtMacro, { readonly StmtMacro: unique symbol }>()("StmtMacro", {
  mac: Macro,
  ...Trivia.fields
}) {}

/**
 * An item declared inside a block: a nested `fn`, `struct`, `use` and so on.
 *
 * @since 0.0.0
 * @category statements
 */
export class StmtItem extends Schema.TaggedClass<StmtItem, { readonly StmtItem: unique symbol }>()("StmtItem", {
  item: Schema.suspend((): Schema.Schema<Item> => Item)
}) {}

/**
 * Any statement.
 *
 * @since 0.0.0
 * @category statements
 */
export const Stmt = Schema.Union([Local, StmtExpr, StmtMacro, StmtItem])

/**
 * @since 0.0.0
 * @category statements
 */
export type Stmt = typeof Stmt.Type

/**
 * A block: `{ stmts }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Block extends Schema.TaggedClass<Block, { readonly Block: unique symbol }>()("Block", {
  stmts: Schema.Array(Stmt)
}) {}

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

const label = Schema.optionalKey(Lifetime)

/**
 * The binary operators, including compound assignment (`+=`). Plain
 * assignment is {@link ExprAssign}.
 *
 * @since 0.0.0
 * @category expressions
 */
export const BinOp = Schema.Literals([
  "+",
  "-",
  "*",
  "/",
  "%",
  "&&",
  "||",
  "^",
  "&",
  "|",
  "<<",
  ">>",
  "==",
  "<",
  "<=",
  "!=",
  ">=",
  ">",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "^=",
  "&=",
  "|=",
  "<<=",
  ">>="
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type BinOp = typeof BinOp.Type

/**
 * `[a, b, c]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprArray extends Schema.TaggedClass<ExprArray, { readonly ExprArray: unique symbol }>()("ExprArray", {
  elems: Schema.Array(suspendExpr)
}) {}

/**
 * `a = b`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprAssign extends Schema.TaggedClass<ExprAssign, { readonly ExprAssign: unique symbol }>()("ExprAssign", {
  left: suspendExpr,
  right: suspendExpr
}) {}

/**
 * `async { … }` or `async move { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprAsync extends Schema.TaggedClass<ExprAsync, { readonly ExprAsync: unique symbol }>()("ExprAsync", {
  capture: Schema.optionalKey(Schema.Boolean),
  block: Block
}) {}

/**
 * `fut.await`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprAwait extends Schema.TaggedClass<ExprAwait, { readonly ExprAwait: unique symbol }>()("ExprAwait", {
  base: suspendExpr
}) {}

/**
 * `a + b`, `a && b`, `a += b`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprBinary extends Schema.TaggedClass<ExprBinary, { readonly ExprBinary: unique symbol }>()("ExprBinary", {
  left: suspendExpr,
  op: BinOp,
  right: suspendExpr
}) {}

/**
 * A block expression, optionally labelled: `{ … }`, `'a: { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprBlock extends Schema.TaggedClass<ExprBlock, { readonly ExprBlock: unique symbol }>()("ExprBlock", {
  label,
  block: Block
}) {}

/**
 * `break`, `break 'a`, `break value`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprBreak extends Schema.TaggedClass<ExprBreak, { readonly ExprBreak: unique symbol }>()("ExprBreak", {
  label,
  expr: Schema.optionalKey(suspendExpr)
}) {}

/**
 * A function call: `f(a, b)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprCall extends Schema.TaggedClass<ExprCall, { readonly ExprCall: unique symbol }>()("ExprCall", {
  func: suspendExpr,
  args: Schema.Array(suspendExpr)
}) {}

/**
 * `x as u8`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprCast extends Schema.TaggedClass<ExprCast, { readonly ExprCast: unique symbol }>()("ExprCast", {
  expr: suspendExpr,
  ty: Type
}) {}

/**
 * A closure parameter: a pattern with an optional type.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ClosureParam extends Schema.TaggedClass<ClosureParam, { readonly ClosureParam: unique symbol }>()(
  "ClosureParam",
  {
    pat: suspendPat,
    ty: Schema.optionalKey(Type)
  }
) {}

/**
 * A closure: `|x| x + 1`, `move || { … }`, `async |x: u8| -> u8 { x }`. A
 * closure with a return type needs a block body, so the printer wraps any
 * other body in one.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprClosure extends Schema.TaggedClass<ExprClosure, { readonly ExprClosure: unique symbol }>()(
  "ExprClosure",
  {
    asyncness: Schema.optionalKey(Schema.Boolean),
    capture: Schema.optionalKey(Schema.Boolean),
    inputs: Schema.Array(ClosureParam),
    output: Schema.optionalKey(Type),
    body: suspendExpr
  }
) {}

/**
 * `const { … }`, an inline const block.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprConst extends Schema.TaggedClass<ExprConst, { readonly ExprConst: unique symbol }>()("ExprConst", {
  block: Block
}) {}

/**
 * `continue` or `continue 'a`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprContinue extends Schema.TaggedClass<ExprContinue, { readonly ExprContinue: unique symbol }>()(
  "ExprContinue",
  { label }
) {}

/**
 * Field access: `point.x`, `pair.0`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprField extends Schema.TaggedClass<ExprField, { readonly ExprField: unique symbol }>()("ExprField", {
  base: suspendExpr,
  member: Member
}) {}

/**
 * `for pat in expr { … }`, optionally labelled.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprForLoop extends Schema.TaggedClass<ExprForLoop, { readonly ExprForLoop: unique symbol }>()(
  "ExprForLoop",
  {
    label,
    pat: suspendPat,
    expr: suspendExpr,
    body: Block
  }
) {}

/**
 * `if cond { … } else …`. The condition may be a let chain
 * (`let Some(x) = a && x > 0`, Rust 2024); the `else` branch is a block or
 * another `if`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprIf extends Schema.TaggedClass<ExprIf, { readonly ExprIf: unique symbol }>()("ExprIf", {
  cond: suspendExpr,
  thenBranch: Block,
  elseBranch: Schema.optionalKey(Schema.Union([Block, Schema.suspend((): Schema.Schema<ExprIf> => ExprIf)]))
}) {}

/**
 * Indexing: `a[i]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprIndex extends Schema.TaggedClass<ExprIndex, { readonly ExprIndex: unique symbol }>()("ExprIndex", {
  expr: suspendExpr,
  index: suspendExpr
}) {}

/**
 * `_` on the left of a destructuring assignment.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprInfer extends Schema.TaggedClass<ExprInfer, { readonly ExprInfer: unique symbol }>()(
  "ExprInfer",
  {}
) {}

/**
 * `let pat = expr` in an `if` or `while` condition.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprLet extends Schema.TaggedClass<ExprLet, { readonly ExprLet: unique symbol }>()("ExprLet", {
  pat: suspendPat,
  expr: suspendExpr
}) {}

/**
 * `loop { … }`, optionally labelled.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprLoop extends Schema.TaggedClass<ExprLoop, { readonly ExprLoop: unique symbol }>()("ExprLoop", {
  label,
  body: Block
}) {}

/**
 * A macro in expression position: `vec![1, 2]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprMacro extends Schema.TaggedClass<ExprMacro, { readonly ExprMacro: unique symbol }>()("ExprMacro", {
  mac: Macro
}) {}

/**
 * One arm of a `match`: `pat if guard => body`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Arm extends Schema.TaggedClass<Arm, { readonly Arm: unique symbol }>()("Arm", {
  pat: suspendPat,
  guard: Schema.optionalKey(suspendExpr),
  body: suspendExpr,
  ...Trivia.fields
}) {}

/**
 * `match expr { arms }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprMatch extends Schema.TaggedClass<ExprMatch, { readonly ExprMatch: unique symbol }>()("ExprMatch", {
  expr: suspendExpr,
  arms: Schema.Array(Arm)
}) {}

/**
 * A method call: `x.f(a)`, `iter.collect::<Vec<_>>()`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprMethodCall extends Schema.TaggedClass<ExprMethodCall, { readonly ExprMethodCall: unique symbol }>()(
  "ExprMethodCall",
  {
    receiver: suspendExpr,
    method: Ident,
    turbofish: Schema.optionalKey(AngleBracketedGenericArguments),
    args: Schema.Array(suspendExpr)
  }
) {}

/**
 * A range: `a..b`, `a..=b`, `a..`, `..b`, `..`. `inclusive` makes the end
 * inclusive (`..=`), so it only applies with an end.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprRange extends Schema.TaggedClass<ExprRange, { readonly ExprRange: unique symbol }>()("ExprRange", {
  start: Schema.optionalKey(suspendExpr),
  end: Schema.optionalKey(suspendExpr),
  inclusive: Schema.optionalKey(Schema.Boolean)
}) {}

/**
 * `&raw const place` or `&raw mut place`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprRawAddr extends Schema.TaggedClass<ExprRawAddr, { readonly ExprRawAddr: unique symbol }>()(
  "ExprRawAddr",
  {
    mutable: Schema.Boolean,
    expr: suspendExpr
  }
) {}

/**
 * `&x` or `&mut x`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprReference extends Schema.TaggedClass<ExprReference, { readonly ExprReference: unique symbol }>()(
  "ExprReference",
  {
    mutable: Schema.Boolean,
    expr: suspendExpr
  }
) {}

/**
 * `[value; len]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprRepeat extends Schema.TaggedClass<ExprRepeat, { readonly ExprRepeat: unique symbol }>()("ExprRepeat", {
  expr: suspendExpr,
  len: suspendExpr
}) {}

/**
 * `return` or `return value`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprReturn extends Schema.TaggedClass<ExprReturn, { readonly ExprReturn: unique symbol }>()("ExprReturn", {
  expr: Schema.optionalKey(suspendExpr)
}) {}

/**
 * One field of a struct literal. Printed shorthand (`x`) when the value is
 * a lone path naming the field.
 *
 * @since 0.0.0
 * @category expressions
 */
export class FieldValue extends Schema.TaggedClass<FieldValue, { readonly FieldValue: unique symbol }>()("FieldValue", {
  member: Member,
  expr: suspendExpr
}) {}

/**
 * A struct literal: `Point { x, y: 0 }`, `Config { debug: true, ..base }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprStruct extends Schema.TaggedClass<ExprStruct, { readonly ExprStruct: unique symbol }>()("ExprStruct", {
  qself: Schema.optionalKey(QSelf),
  path: Path,
  fields: Schema.Array(FieldValue),
  rest: Schema.optionalKey(suspendExpr)
}) {}

/**
 * `expr?`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprTry extends Schema.TaggedClass<ExprTry, { readonly ExprTry: unique symbol }>()("ExprTry", {
  expr: suspendExpr
}) {}

/**
 * A tuple: `()`, `(a,)`, `(a, b)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprTuple extends Schema.TaggedClass<ExprTuple, { readonly ExprTuple: unique symbol }>()("ExprTuple", {
  elems: Schema.Array(suspendExpr)
}) {}

/**
 * A prefix operator: `*x`, `!x`, `-x`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprUnary extends Schema.TaggedClass<ExprUnary, { readonly ExprUnary: unique symbol }>()("ExprUnary", {
  op: Schema.Literals(["*", "!", "-"]),
  expr: suspendExpr
}) {}

/**
 * `unsafe { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprUnsafe extends Schema.TaggedClass<ExprUnsafe, { readonly ExprUnsafe: unique symbol }>()("ExprUnsafe", {
  block: Block
}) {}

/**
 * `while cond { … }`, optionally labelled; the condition may be a let chain.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExprWhile extends Schema.TaggedClass<ExprWhile, { readonly ExprWhile: unique symbol }>()("ExprWhile", {
  label,
  cond: suspendExpr,
  body: Block
}) {}

/**
 * Any expression. There is no parenthesised-expression node: the printer
 * adds the parentheses precedence and the grammar need.
 *
 * @since 0.0.0
 * @category expressions
 */
export type Expr =
  | ExprArray
  | ExprAssign
  | ExprAsync
  | ExprAwait
  | ExprBinary
  | ExprBlock
  | ExprBreak
  | ExprCall
  | ExprCast
  | ExprClosure
  | ExprConst
  | ExprContinue
  | ExprField
  | ExprForLoop
  | ExprIf
  | ExprIndex
  | ExprInfer
  | ExprLet
  | ExprLit
  | ExprLoop
  | ExprMacro
  | ExprMatch
  | ExprMethodCall
  | ExprPath
  | ExprRange
  | ExprRawAddr
  | ExprReference
  | ExprRepeat
  | ExprReturn
  | ExprStruct
  | ExprTry
  | ExprTuple
  | ExprUnary
  | ExprUnsafe
  | ExprWhile

/**
 * @since 0.0.0
 * @category expressions
 */
export const Expr: Schema.Schema<Expr> = Schema.Union([
  ExprArray,
  ExprAssign,
  ExprAsync,
  ExprAwait,
  ExprBinary,
  ExprBlock,
  ExprBreak,
  ExprCall,
  ExprCast,
  ExprClosure,
  ExprConst,
  ExprContinue,
  ExprField,
  ExprForLoop,
  ExprIf,
  ExprIndex,
  ExprInfer,
  ExprLet,
  ExprLit,
  ExprLoop,
  ExprMacro,
  ExprMatch,
  ExprMethodCall,
  ExprPath,
  ExprRange,
  ExprRawAddr,
  ExprReference,
  ExprRepeat,
  ExprReturn,
  ExprStruct,
  ExprTry,
  ExprTuple,
  ExprUnary,
  ExprUnsafe,
  ExprWhile
])

// ---------------------------------------------------------------------------
// Attributes and visibility
// ---------------------------------------------------------------------------

/**
 * An attribute's content that is just a path: `test` in `#[test]`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class MetaPath extends Schema.TaggedClass<MetaPath, { readonly MetaPath: unique symbol }>()("MetaPath", {
  path: Path
}) {}

/**
 * An attribute's content with arguments: `derive(Debug, Clone)`,
 * `unsafe(no_mangle)`. The tokens pass through unchecked, like a macro's.
 *
 * @since 0.0.0
 * @category attributes
 */
export class MetaList extends Schema.TaggedClass<MetaList, { readonly MetaList: unique symbol }>()("MetaList", {
  path: Path,
  tokens: Schema.String
}) {}

/**
 * An attribute's content with a value: `path = "x"` in `#[path = "x"]`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class MetaNameValue extends Schema.TaggedClass<MetaNameValue, { readonly MetaNameValue: unique symbol }>()(
  "MetaNameValue",
  {
    path: Path,
    value: suspendExpr
  }
) {}

/**
 * An attribute's content.
 *
 * @since 0.0.0
 * @category attributes
 */
export const Meta = Schema.Union([MetaPath, MetaList, MetaNameValue])

/**
 * @since 0.0.0
 * @category attributes
 */
export type Meta = typeof Meta.Type

/**
 * An attribute: `#[derive(Debug)]`, or `#![allow(dead_code)]` when `inner`,
 * applying to the enclosing module or file. `unsafety` wraps the content as
 * Rust 2024 requires for attributes such as `#[unsafe(no_mangle)]`.
 * Documentation goes in a node's trivia as a `DocComment` rather than as
 * `#[doc]`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class Attribute extends Schema.TaggedClass<Attribute, { readonly Attribute: unique symbol }>()("Attribute", {
  inner: Schema.optionalKey(Schema.Boolean),
  unsafety: Schema.optionalKey(Schema.Boolean),
  meta: Meta
}) {}

/**
 * Visible within a module given by path: `pub(in crate::model)`.
 *
 * @since 0.0.0
 * @category visibility
 */
export class VisRestricted extends Schema.TaggedClass<VisRestricted, { readonly VisRestricted: unique symbol }>()(
  "VisRestricted",
  {
    path: Path
  }
) {}

/**
 * A visibility: `pub`, `pub(crate)`, `pub(super)`, `pub(self)` or
 * `pub(in path)`. Leave it out for private.
 *
 * @since 0.0.0
 * @category visibility
 */
export const Visibility = Schema.Union([
  Schema.Literals(["pub", "pub(crate)", "pub(super)", "pub(self)"]),
  VisRestricted
])

/**
 * @since 0.0.0
 * @category visibility
 */
export type Visibility = typeof Visibility.Type

const attrs = Schema.optionalKey(Schema.Array(Attribute))
const vis = Schema.optionalKey(Visibility)
const generics = Schema.optionalKey(Generics)
const flag = Schema.optionalKey(Schema.Boolean)

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

/**
 * `self` by value: `self`, `mut self`, or with an explicit type,
 * `self: Box<Self>`.
 *
 * @since 0.0.0
 * @category functions
 */
export class Receiver extends Schema.TaggedClass<Receiver, { readonly Receiver: unique symbol }>()("Receiver", {
  mutable: flag,
  ty: Schema.optionalKey(Type)
}) {}

/**
 * `self` by reference: `&self`, `&mut self`, `&'a self`.
 *
 * @since 0.0.0
 * @category functions
 */
export class RefReceiver extends Schema.TaggedClass<RefReceiver, { readonly RefReceiver: unique symbol }>()(
  "RefReceiver",
  {
    lifetime: Schema.optionalKey(Lifetime),
    mutable: flag
  }
) {}

/**
 * A typed function parameter: `x: u8`, `(a, b): (u8, u8)`.
 *
 * @since 0.0.0
 * @category functions
 */
export class PatType extends Schema.TaggedClass<PatType, { readonly PatType: unique symbol }>()("PatType", {
  attrs,
  pat: suspendPat,
  ty: Type
}) {}

/**
 * A function parameter.
 *
 * @since 0.0.0
 * @category functions
 */
export const FnArg = Schema.Union([Receiver, RefReceiver, PatType])

/**
 * @since 0.0.0
 * @category functions
 */
export type FnArg = typeof FnArg.Type

/**
 * A function signature: `const async unsafe extern "C" fn name<T>(args) -> R where …`.
 *
 * @since 0.0.0
 * @category functions
 */
export class Signature extends Schema.TaggedClass<Signature, { readonly Signature: unique symbol }>()("Signature", {
  constness: flag,
  asyncness: flag,
  unsafety: flag,
  abi: Schema.optionalKey(LitStr),
  ident: Ident,
  generics,
  inputs: Schema.Array(FnArg),
  output: Schema.optionalKey(Type)
}) {}

// ---------------------------------------------------------------------------
// Structs and enums
// ---------------------------------------------------------------------------

/**
 * A named field: `pub name: String`.
 *
 * @since 0.0.0
 * @category structs
 */
export class Field extends Schema.TaggedClass<Field, { readonly Field: unique symbol }>()("Field", {
  attrs,
  vis,
  ident: Ident,
  ty: Type,
  ...Trivia.fields
}) {}

/**
 * A tuple struct's or variant's field: `pub u8`.
 *
 * @since 0.0.0
 * @category structs
 */
export class TupleField extends Schema.TaggedClass<TupleField, { readonly TupleField: unique symbol }>()("TupleField", {
  attrs,
  vis,
  ty: Type
}) {}

/**
 * `{ a: A, b: B }`.
 *
 * @since 0.0.0
 * @category structs
 */
export class FieldsNamed extends Schema.TaggedClass<FieldsNamed, { readonly FieldsNamed: unique symbol }>()(
  "FieldsNamed",
  {
    named: Schema.Array(Field)
  }
) {}

/**
 * `(A, B)`.
 *
 * @since 0.0.0
 * @category structs
 */
export class FieldsUnnamed extends Schema.TaggedClass<FieldsUnnamed, { readonly FieldsUnnamed: unique symbol }>()(
  "FieldsUnnamed",
  {
    unnamed: Schema.Array(TupleField)
  }
) {}

/**
 * No fields: a unit struct or variant.
 *
 * @since 0.0.0
 * @category structs
 */
export class FieldsUnit extends Schema.TaggedClass<FieldsUnit, { readonly FieldsUnit: unique symbol }>()(
  "FieldsUnit",
  {}
) {}

/**
 * A struct's or variant's fields.
 *
 * @since 0.0.0
 * @category structs
 */
export const Fields = Schema.Union([FieldsNamed, FieldsUnnamed, FieldsUnit])

/**
 * @since 0.0.0
 * @category structs
 */
export type Fields = typeof Fields.Type

/**
 * An enum variant: `A`, `B(u8)`, `C { x: u8 }`, `D = 4`.
 *
 * @since 0.0.0
 * @category enums
 */
export class Variant extends Schema.TaggedClass<Variant, { readonly Variant: unique symbol }>()("Variant", {
  attrs,
  ident: Ident,
  fields: Fields,
  discriminant: Schema.optionalKey(suspendExpr),
  ...Trivia.fields
}) {}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

const suspendItem = Schema.suspend((): Schema.Schema<Item> => Item)

/**
 * `const NAME: Type = expr;`, or `const _: () = …;` for an unnamed constant.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemConst extends Schema.TaggedClass<ItemConst, { readonly ItemConst: unique symbol }>()("ItemConst", {
  attrs,
  vis,
  ident: Schema.Union([Ident, Schema.Literal("_")]),
  ty: Type,
  expr: suspendExpr,
  ...Trivia.fields
}) {}

/**
 * An enum.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemEnum extends Schema.TaggedClass<ItemEnum, { readonly ItemEnum: unique symbol }>()("ItemEnum", {
  attrs,
  vis,
  ident: Ident,
  generics,
  variants: Schema.Array(Variant),
  ...Trivia.fields
}) {}

/**
 * A function.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemFn extends Schema.TaggedClass<ItemFn, { readonly ItemFn: unique symbol }>()("ItemFn", {
  attrs,
  vis,
  sig: Signature,
  block: Block,
  ...Trivia.fields
}) {}

/**
 * The trait an `impl` implements: `Display`, or `!Send` when `negative`.
 *
 * @since 0.0.0
 * @category items
 */
export class ImplTrait extends Schema.TaggedClass<ImplTrait, { readonly ImplTrait: unique symbol }>()("ImplTrait", {
  negative: flag,
  path: Path
}) {}

/**
 * An associated constant in an `impl`.
 *
 * @since 0.0.0
 * @category impls
 */
export class ImplItemConst extends Schema.TaggedClass<ImplItemConst, { readonly ImplItemConst: unique symbol }>()(
  "ImplItemConst",
  {
    attrs,
    vis,
    ident: Ident,
    ty: Type,
    expr: suspendExpr,
    ...Trivia.fields
  }
) {}

/**
 * A method or associated function in an `impl`.
 *
 * @since 0.0.0
 * @category impls
 */
export class ImplItemFn extends Schema.TaggedClass<ImplItemFn, { readonly ImplItemFn: unique symbol }>()("ImplItemFn", {
  attrs,
  vis,
  sig: Signature,
  block: Block,
  ...Trivia.fields
}) {}

/**
 * An associated type in an `impl`: `type Item = u8;`.
 *
 * @since 0.0.0
 * @category impls
 */
export class ImplItemType extends Schema.TaggedClass<ImplItemType, { readonly ImplItemType: unique symbol }>()(
  "ImplItemType",
  {
    attrs,
    vis,
    ident: Ident,
    generics,
    ty: Type,
    ...Trivia.fields
  }
) {}

/**
 * A macro invocation in an `impl`, trait or module: `my_macro!(…);`, or
 * `macro_rules! name { … }` with an `ident`.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemMacro extends Schema.TaggedClass<ItemMacro, { readonly ItemMacro: unique symbol }>()("ItemMacro", {
  attrs,
  ident: Schema.optionalKey(Ident),
  mac: Macro,
  ...Trivia.fields
}) {}

/**
 * An item in an `impl` block.
 *
 * @since 0.0.0
 * @category impls
 */
export const ImplItem = Schema.Union([ImplItemConst, ImplItemFn, ImplItemType, ItemMacro])

/**
 * @since 0.0.0
 * @category impls
 */
export type ImplItem = typeof ImplItem.Type

/**
 * An `impl` block: inherent (`impl<T> Stack<T>`) or of a trait
 * (`unsafe impl Send for Handle`).
 *
 * @since 0.0.0
 * @category items
 */
export class ItemImpl extends Schema.TaggedClass<ItemImpl, { readonly ItemImpl: unique symbol }>()("ItemImpl", {
  attrs,
  unsafety: flag,
  generics,
  trait: Schema.optionalKey(ImplTrait),
  selfTy: Type,
  items: Schema.Array(ImplItem),
  ...Trivia.fields
}) {}

/**
 * A module: `mod name;` when `content` is absent, otherwise `mod name { … }`.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemMod extends Schema.TaggedClass<ItemMod, { readonly ItemMod: unique symbol }>()("ItemMod", {
  attrs,
  vis,
  ident: Ident,
  content: Schema.optionalKey(Schema.Array(suspendItem)),
  ...Trivia.fields
}) {}

/**
 * `static NAME: Type = expr;` or `static mut`.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemStatic extends Schema.TaggedClass<ItemStatic, { readonly ItemStatic: unique symbol }>()("ItemStatic", {
  attrs,
  vis,
  mutable: flag,
  ident: Ident,
  ty: Type,
  expr: suspendExpr,
  ...Trivia.fields
}) {}

/**
 * A struct: named (`struct P { x: u8 }`), tuple (`struct P(u8);`) or unit
 * (`struct P;`).
 *
 * @since 0.0.0
 * @category items
 */
export class ItemStruct extends Schema.TaggedClass<ItemStruct, { readonly ItemStruct: unique symbol }>()("ItemStruct", {
  attrs,
  vis,
  ident: Ident,
  generics,
  fields: Fields,
  ...Trivia.fields
}) {}

/**
 * An associated constant in a trait, with an optional default.
 *
 * @since 0.0.0
 * @category traits
 */
export class TraitItemConst extends Schema.TaggedClass<TraitItemConst, { readonly TraitItemConst: unique symbol }>()(
  "TraitItemConst",
  {
    attrs,
    ident: Ident,
    ty: Type,
    default: Schema.optionalKey(suspendExpr),
    ...Trivia.fields
  }
) {}

/**
 * A method in a trait: a signature, with a default body when given.
 *
 * @since 0.0.0
 * @category traits
 */
export class TraitItemFn extends Schema.TaggedClass<TraitItemFn, { readonly TraitItemFn: unique symbol }>()(
  "TraitItemFn",
  {
    attrs,
    sig: Signature,
    default: Schema.optionalKey(Block),
    ...Trivia.fields
  }
) {}

/**
 * An associated type in a trait: `type Item: Clone = u8;`.
 *
 * @since 0.0.0
 * @category traits
 */
export class TraitItemType extends Schema.TaggedClass<TraitItemType, { readonly TraitItemType: unique symbol }>()(
  "TraitItemType",
  {
    attrs,
    ident: Ident,
    generics,
    bounds: Schema.Array(TypeParamBound),
    default: Schema.optionalKey(Type),
    ...Trivia.fields
  }
) {}

/**
 * An item in a trait.
 *
 * @since 0.0.0
 * @category traits
 */
export const TraitItem = Schema.Union([TraitItemConst, TraitItemFn, TraitItemType, ItemMacro])

/**
 * @since 0.0.0
 * @category traits
 */
export type TraitItem = typeof TraitItem.Type

/**
 * A trait: `pub unsafe trait Name<T>: Super + 'static { … }`.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemTrait extends Schema.TaggedClass<ItemTrait, { readonly ItemTrait: unique symbol }>()("ItemTrait", {
  attrs,
  vis,
  unsafety: flag,
  ident: Ident,
  generics,
  supertraits: Schema.Array(TypeParamBound),
  items: Schema.Array(TraitItem),
  ...Trivia.fields
}) {}

/**
 * A type alias: `type Result<T> = std::result::Result<T, Error>;`.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemType extends Schema.TaggedClass<ItemType, { readonly ItemType: unique symbol }>()("ItemType", {
  attrs,
  vis,
  ident: Ident,
  generics,
  ty: Type,
  ...Trivia.fields
}) {}

const UseIdent = Schema.Union([Ident, PathKeyword])
const suspendUseTree = Schema.suspend((): Schema.Schema<UseTree> => UseTree)

/**
 * `name::rest` in a `use` tree.
 *
 * @since 0.0.0
 * @category use
 */
export class UsePath extends Schema.TaggedClass<UsePath, { readonly UsePath: unique symbol }>()("UsePath", {
  ident: UseIdent,
  tree: suspendUseTree
}) {}

/**
 * The name a `use` tree ends in: `HashMap`, or `self` inside a group.
 *
 * @since 0.0.0
 * @category use
 */
export class UseName extends Schema.TaggedClass<UseName, { readonly UseName: unique symbol }>()("UseName", {
  ident: UseIdent
}) {}

/**
 * `name as rename`, or `name as _` to import a trait's methods only.
 *
 * @since 0.0.0
 * @category use
 */
export class UseRename extends Schema.TaggedClass<UseRename, { readonly UseRename: unique symbol }>()("UseRename", {
  ident: UseIdent,
  rename: Schema.Union([Ident, Schema.Literal("_")])
}) {}

/**
 * `*`.
 *
 * @since 0.0.0
 * @category use
 */
export class UseGlob extends Schema.TaggedClass<UseGlob, { readonly UseGlob: unique symbol }>()("UseGlob", {}) {}

/**
 * `{a, b::c}`.
 *
 * @since 0.0.0
 * @category use
 */
export class UseGroup extends Schema.TaggedClass<UseGroup, { readonly UseGroup: unique symbol }>()("UseGroup", {
  items: Schema.Array(suspendUseTree)
}) {}

/**
 * A `use` tree.
 *
 * @since 0.0.0
 * @category use
 */
export type UseTree = UsePath | UseName | UseRename | UseGlob | UseGroup

/**
 * @since 0.0.0
 * @category use
 */
export const UseTree: Schema.Schema<UseTree> = Schema.Union([UsePath, UseName, UseRename, UseGlob, UseGroup])

/**
 * A `use` declaration: `use std::{fmt, io};`, `pub use crate::model::*;`.
 *
 * @since 0.0.0
 * @category items
 */
export class ItemUse extends Schema.TaggedClass<ItemUse, { readonly ItemUse: unique symbol }>()("ItemUse", {
  attrs,
  vis,
  leadingColon: flag,
  tree: UseTree,
  ...Trivia.fields
}) {}

/**
 * Any item.
 *
 * @since 0.0.0
 * @category items
 */
export type Item =
  | ItemConst
  | ItemEnum
  | ItemFn
  | ItemImpl
  | ItemMacro
  | ItemMod
  | ItemStatic
  | ItemStruct
  | ItemTrait
  | ItemType
  | ItemUse

/**
 * @since 0.0.0
 * @category items
 */
export const Item: Schema.Schema<Item> = Schema.Union([
  ItemConst,
  ItemEnum,
  ItemFn,
  ItemImpl,
  ItemMacro,
  ItemMod,
  ItemStatic,
  ItemStruct,
  ItemTrait,
  ItemType,
  ItemUse
])

/**
 * A whole source file: inner documentation (`//!`), inner attributes
 * (`#![…]`) and items.
 *
 * @since 0.0.0
 * @category files
 */
export class File extends Schema.TaggedClass<File, { readonly File: unique symbol }>()("File", {
  docs: Schema.optionalKey(Schema.String),
  attrs,
  items: Schema.Array(suspendItem)
}) {}
