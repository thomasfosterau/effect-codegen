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
 * One `::`-separated segment of a {@link Path}.
 *
 * @since 0.0.0
 * @category paths
 */
export class PathSegment extends Schema.TaggedClass<PathSegment, { readonly PathSegment: unique symbol }>()(
  "PathSegment",
  {
    ident: Schema.Union([Ident, PathKeyword])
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
