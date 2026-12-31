/**
 * Literal values, checked when constructed, and the per-language strategies
 * that write them as source text.
 *
 * @since 0.0.0
 */
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"

// With the `u` flag a paired surrogate reads as one code point, so only lone ones match.
const loneSurrogate = /\p{Cs}/u
const isWellFormed = (text: string): boolean => !loneSurrogate.test(text)
const oneCodePoint = /^.$/su

/**
 * A string literal's value: well-formed Unicode, so no lone surrogates, which
 * no UTF-8 target can represent.
 *
 * @since 0.0.0
 * @category models
 */
export class StringLiteral extends Schema.TaggedClass<StringLiteral, { readonly StringLiteral: unique symbol }>()(
  "StringLiteral",
  {
    value: Schema.String.check(
      Schema.makeFilter((text) => isWellFormed(text) || "a string literal must be well-formed Unicode", {
        identifier: "WellFormedString",
        title: "well-formed string",
        description: "a string with no lone surrogates"
      })
    )
  }
) {}

/**
 * A character literal's value: exactly one Unicode scalar value.
 *
 * @since 0.0.0
 * @category models
 */
export class CharLiteral extends Schema.TaggedClass<CharLiteral, { readonly CharLiteral: unique symbol }>()(
  "CharLiteral",
  {
    value: Schema.String.check(
      Schema.makeFilter(
        (text) =>
          (isWellFormed(text) && oneCodePoint.test(text)) ||
          "a character literal must be exactly one Unicode scalar value",
        {
          identifier: "UnicodeScalar",
          title: "Unicode scalar value",
          description: "a string holding exactly one Unicode scalar value"
        }
      )
    )
  }
) {}

/**
 * An integer literal's value, unbounded; the language decides which type it
 * gets and whether it fits.
 *
 * @since 0.0.0
 * @category models
 */
export class IntegerLiteral extends Schema.TaggedClass<IntegerLiteral, { readonly IntegerLiteral: unique symbol }>()(
  "IntegerLiteral",
  {
    value: Schema.BigInt
  }
) {}

/**
 * A floating-point literal's value. Must be finite: NaN and the infinities
 * aren't literals in any target, so languages spell them as constants.
 *
 * @since 0.0.0
 * @category models
 */
export class FloatLiteral extends Schema.TaggedClass<FloatLiteral, { readonly FloatLiteral: unique symbol }>()(
  "FloatLiteral",
  {
    value: Schema.Finite
  }
) {}

/**
 * @since 0.0.0
 * @category models
 */
export class BooleanLiteral extends Schema.TaggedClass<BooleanLiteral, { readonly BooleanLiteral: unique symbol }>()(
  "BooleanLiteral",
  {
    value: Schema.Boolean
  }
) {}

/**
 * Any literal value.
 *
 * @since 0.0.0
 * @category models
 */
export const Literal = Schema.Union([StringLiteral, CharLiteral, IntegerLiteral, FloatLiteral, BooleanLiteral])

/**
 * @since 0.0.0
 * @category models
 */
export type Literal = typeof Literal.Type

/**
 * How a language writes the contents of a quoted literal. `quote` delimits
 * it; `escapes` maps characters to their short escapes (the quote itself
 * should be among them); `unicode` writes any other code point that
 * `isPrintable` rejects.
 *
 * @since 0.0.0
 * @category models
 */
export interface Escaper {
  readonly quote: string
  readonly escapes: HashMap.HashMap<string, string>
  readonly unicode: (codePoint: number) => string
  readonly isPrintable: (char: string) => boolean
}

const unprintable = /^[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}]$/u

/**
 * The default for {@link Escaper.isPrintable}: everything except controls,
 * format characters, line and paragraph separators, private-use and
 * unassigned code points, so invisible characters always show as escapes.
 *
 * @since 0.0.0
 * @category escapers
 */
export const isPrintable = (char: string): boolean => !unprintable.test(char)

/**
 * A {@link Escaper.unicode} writing the code point in hex between `open` and
 * `close`, as Rust and Swift's `\u{1F600}`.
 *
 * @since 0.0.0
 * @category escapers
 */
export const bracedUnicode =
  (open: string, close: string) =>
  (codePoint: number): string =>
    `${open}${codePoint.toString(16).toUpperCase()}${close}`

/**
 * A {@link Escaper.unicode} writing each UTF-16 code unit as `marker` and four
 * hex digits, as Kotlin and Java's `😀`.
 *
 * @since 0.0.0
 * @category escapers
 */
export const utf16Unicode = (marker: string) => {
  const hex = (unit: number) => `${marker}${unit.toString(16).toUpperCase().padStart(4, "0")}`
  return (codePoint: number): string => {
    if (codePoint < 0x10000) {
      return hex(codePoint)
    }
    const offset = codePoint - 0x10000
    return hex(0xd800 + (offset >> 10)) + hex(0xdc00 + (offset & 0x3ff))
  }
}

/**
 * Writes `value` between the escaper's quotes, escaping per character.
 *
 * @since 0.0.0
 * @category printing
 */
export const quote = (escaper: Escaper, value: string): string => {
  const escape = (char: string): string =>
    Option.getOrElse(HashMap.get(escaper.escapes, char), () =>
      escaper.isPrintable(char) ? char : escaper.unicode(char.codePointAt(0) ?? 0)
    )
  return `${escaper.quote}${Array.map(Array.fromIterable(value), escape).join("")}${escaper.quote}`
}

/**
 * Writes an integer in decimal. A negative value gets a leading `-`, which
 * most grammars parse as a prefix operator: printers should parenthesise it
 * like one.
 *
 * @since 0.0.0
 * @category printing
 */
export const integerText = (value: bigint): string => value.toString()

/**
 * Writes a float as the shortest text that reads back as the same double,
 * always with a `.` or exponent so it isn't mistaken for an integer, and
 * keeping the sign of `-0`. Uses an exponent from 1e21 and below 1e-6, as
 * JavaScript does.
 *
 * @since 0.0.0
 * @category printing
 */
export const floatText = (value: number): string => {
  const text = Object.is(value, -0) ? "-0" : String(value)
  return /[.e]/.test(text) ? text : `${text}.0`
}
