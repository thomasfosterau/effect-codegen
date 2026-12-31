/**
 * C# literals: characters, strings, integers, reals, decimals, booleans and
 * `null`, and how each is written. Interpolated strings are expressions, so
 * they live in the syntax tree.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as BigDecimal from "effect/BigDecimal"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import * as Strings from "./internal/string.ts"

/**
 * A character literal (`'c'`). A C# `char` is one UTF-16 code unit, so the
 * value must be in the Basic Multilingual Plane.
 *
 * @since 0.0.0
 * @category models
 */
export class CharConstant extends Schema.TaggedClass<CharConstant, { readonly CharConstant: unique symbol }>()(
  "CharConstant",
  {
    value: CoreLiteral.CharLiteral.check(
      Schema.makeFilter(
        (charLiteral) =>
          (charLiteral.value.codePointAt(0) ?? 0) <= 0xffff || "a C# char must be in the Basic Multilingual Plane",
        {
          identifier: "CSharpChar",
          title: "C# char",
          description: "a character in the Basic Multilingual Plane"
        }
      )
    )
  }
) {}

/**
 * How a string literal is written: `"…"` with escapes, verbatim `@"…"`, or
 * raw `"""…"""`.
 *
 * @since 0.0.0
 * @category models
 */
export const StringForm = Schema.Literals(["regular", "verbatim", "raw"])

/**
 * @since 0.0.0
 * @category models
 */
export type StringForm = typeof StringForm.Type

/**
 * A string literal. `form` is a preference: verbatim and raw strings have no
 * escapes, so a value they can't hold (invisible characters, carriage
 * returns, and for raw strings an empty value or whitespace at the end of a
 * line) prints as a regular string. `utf8` adds the `u8` suffix, making it a
 * `ReadOnlySpan<byte>`.
 *
 * @since 0.0.0
 * @category models
 */
export class StringConstant extends Schema.TaggedClass<StringConstant, { readonly StringConstant: unique symbol }>()(
  "StringConstant",
  {
    value: CoreLiteral.StringLiteral,
    form: StringForm,
    utf8: Schema.Boolean
  }
) {}

/**
 * How an integer literal is written.
 *
 * @since 0.0.0
 * @category models
 */
export const Radix = Schema.Literals(["decimal", "hexadecimal", "binary"])

/**
 * @since 0.0.0
 * @category models
 */
export type Radix = typeof Radix.Type

/**
 * An integer literal's suffix: `U` for an unsigned type, `L` for a 64-bit
 * one, `UL` for `ulong`, or none, which takes the first of `int`, `uint`,
 * `long` and `ulong` that fits.
 *
 * @since 0.0.0
 * @category models
 */
export const IntegerSuffix = Schema.Literals(["none", "U", "L", "UL"])

/**
 * @since 0.0.0
 * @category models
 */
export type IntegerSuffix = typeof IntegerSuffix.Type

const maxLong = 2n ** 63n - 1n
const maxULong = 2n ** 64n - 1n

// C# reads `-9223372036854775808` (and `-2147483648`) as one literal, but
// only in decimal: `-0x8000000000000000` negates a `ulong`, which fails.
const integerInRange = (self: {
  readonly value: CoreLiteral.IntegerLiteral
  readonly radix: Radix
  readonly suffix: IntegerSuffix
}) => {
  const value = self.value.value
  if (value >= 0n) {
    return value <= maxULong || "an integer literal must be at most ulong.MaxValue"
  }
  if (self.suffix === "U" || self.suffix === "UL") {
    return "an unsigned integer literal can't be negative"
  }
  const limit = self.radix === "decimal" ? maxLong + 1n : maxLong
  return -value <= limit || "a negative integer literal must be at least long.MinValue"
}

/**
 * An integer literal. A negative value prints with a leading `-`, which C#
 * parses as unary minus, so its magnitude must fit a `long`.
 *
 * @since 0.0.0
 * @category models
 */
export class IntegerConstant extends Schema.TaggedClass<IntegerConstant, { readonly IntegerConstant: unique symbol }>()(
  "IntegerConstant",
  Schema.Struct({
    value: CoreLiteral.IntegerLiteral,
    radix: Radix,
    suffix: IntegerSuffix
  }).check(
    Schema.makeFilter(integerInRange, {
      identifier: "CSharpIntegerRange",
      title: "C# integer range",
      description: "an integer that fits the types its suffix allows"
    })
  )
) {}

const maxFloat = 3.4028234663852886e38

/**
 * A `double` literal, or a `float` one (printed with `f`), whose value must
 * be within `float`'s range. A `float` value prints as the shortest `double`
 * text, which C# rounds to the nearest `float`.
 *
 * @since 0.0.0
 * @category models
 */
export class RealConstant extends Schema.TaggedClass<RealConstant, { readonly RealConstant: unique symbol }>()(
  "RealConstant",
  Schema.Struct({
    value: CoreLiteral.FloatLiteral,
    type: Schema.Literals(["double", "float"])
  }).check(
    Schema.makeFilter(
      (self) =>
        self.type === "double" || Math.abs(self.value.value) <= maxFloat || "a float literal must fit in a float",
      {
        identifier: "CSharpRealRange",
        title: "C# real range",
        description: "a floating-point value that fits its type"
      }
    )
  )
) {}

const maxDecimal = BigDecimal.make(2n ** 96n - 1n, 0)

/**
 * A `decimal` literal (printed with `m`), exact up to `decimal`'s 28 or 29
 * significant digits; C# rounds any beyond them.
 *
 * @since 0.0.0
 * @category models
 */
export class DecimalConstant extends Schema.TaggedClass<DecimalConstant, { readonly DecimalConstant: unique symbol }>()(
  "DecimalConstant",
  {
    value: Schema.BigDecimal.check(
      Schema.makeFilter(
        (value) =>
          BigDecimal.isLessThanOrEqualTo(BigDecimal.abs(value), maxDecimal) ||
          "a decimal literal must fit in a decimal",
        {
          identifier: "CSharpDecimalRange",
          title: "C# decimal range",
          description: "a value whose magnitude is at most decimal.MaxValue"
        }
      )
    )
  }
) {}

/**
 * `true` or `false`.
 *
 * @since 0.0.0
 * @category models
 */
export class BooleanConstant extends Schema.TaggedClass<BooleanConstant, { readonly BooleanConstant: unique symbol }>()(
  "BooleanConstant",
  {
    value: CoreLiteral.BooleanLiteral
  }
) {}

/**
 * `null`.
 *
 * @since 0.0.0
 * @category models
 */
export class NullConstant extends Schema.TaggedClass<NullConstant, { readonly NullConstant: unique symbol }>()(
  "NullConstant",
  {}
) {}

/**
 * Any C# literal.
 *
 * @since 0.0.0
 * @category models
 */
export const Literal = Schema.Union([
  CharConstant,
  StringConstant,
  IntegerConstant,
  RealConstant,
  DecimalConstant,
  BooleanConstant,
  NullConstant
])

/**
 * @since 0.0.0
 * @category models
 */
export type Literal = typeof Literal.Type

/**
 * @since 0.0.0
 * @category constructors
 */
export const char = (value: string): CharConstant => new CharConstant({ value: new CoreLiteral.CharLiteral({ value }) })

/**
 * A string literal, regular unless the options ask for another form.
 *
 * @since 0.0.0
 * @category constructors
 */
export const string = (
  value: string,
  options?: { readonly form?: StringForm; readonly utf8?: boolean }
): StringConstant =>
  new StringConstant({
    value: new CoreLiteral.StringLiteral({ value }),
    form: options?.form ?? "regular",
    utf8: options?.utf8 ?? false
  })

/**
 * An integer literal, in decimal with no suffix unless the options say
 * otherwise.
 *
 * @since 0.0.0
 * @category constructors
 */
export const integer = (
  value: bigint,
  options?: { readonly radix?: Radix; readonly suffix?: IntegerSuffix }
): IntegerConstant =>
  new IntegerConstant({
    value: new CoreLiteral.IntegerLiteral({ value }),
    radix: options?.radix ?? "decimal",
    suffix: options?.suffix ?? "none"
  })

/**
 * A `double` literal, or a `float` one with `{ type: "float" }`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const real = (value: number, options?: { readonly type?: "double" | "float" }): RealConstant =>
  new RealConstant({ value: new CoreLiteral.FloatLiteral({ value }), type: options?.type ?? "double" })

/**
 * A `decimal` literal.
 *
 * @since 0.0.0
 * @category constructors
 */
export const decimal = (value: BigDecimal.BigDecimal): DecimalConstant => new DecimalConstant({ value })

/**
 * @since 0.0.0
 * @category constructors
 */
export const boolean = (value: boolean): BooleanConstant =>
  new BooleanConstant({ value: new CoreLiteral.BooleanLiteral({ value }) })

/**
 * @since 0.0.0
 * @category constructors
 */
export const nullConstant: NullConstant = new NullConstant({})

/**
 * The form a string is actually written in: its preferred form when that
 * can hold the value, otherwise regular.
 *
 * @since 0.0.0
 * @category printing
 */
export const stringForm = (self: StringConstant): StringForm =>
  Match.value(self.form).pipe(
    Match.when("verbatim", (form) => (Strings.verbatimWritable(self.value.value) ? form : "regular")),
    Match.when("raw", (form) => (Strings.rawWritable(self.value.value) ? form : "regular")),
    Match.orElse((form) => form)
  )

const printString = (self: StringConstant): Doc.Doc => {
  const value = self.value.value
  const suffix = Doc.text(self.utf8 ? "u8" : "")
  return Match.value(stringForm(self)).pipe(
    Match.when("verbatim", () => Doc.concat(Doc.text(`@"${Strings.verbatim(value, false)}"`), suffix)),
    Match.when("raw", () => {
      const quotes = Doc.text(Strings.rawQuotes(value))
      return Doc.concat(
        quotes,
        Strings.rawBody([Strings.rawLines(value)], Strings.rawIsMultiLine(value)),
        quotes,
        suffix
      )
    }),
    Match.orElse(() => Doc.concat(Doc.text(`"${Strings.regular(value, false)}"`), suffix))
  )
}

const radixPrefix: Record<Radix, string> = { decimal: "", hexadecimal: "0x", binary: "0b" }
const radixBase: Record<Radix, number> = { decimal: 10, hexadecimal: 16, binary: 2 }

const printInteger = (self: IntegerConstant): Doc.Doc => {
  const value = self.value.value
  const sign = value < 0n ? "-" : ""
  const magnitude = (value < 0n ? -value : value).toString(radixBase[self.radix]).toUpperCase()
  const suffix = self.suffix === "none" ? "" : self.suffix
  return Doc.text(`${sign}${radixPrefix[self.radix]}${magnitude}${suffix}`)
}

// Plain digits, never an exponent: `decimal` keeps trailing zeros as its scale.
const decimalText = (value: BigDecimal.BigDecimal): string => {
  const sign = value.value < 0n ? "-" : ""
  const digits = (value.value < 0n ? -value.value : value.value).toString()
  if (value.scale <= 0) {
    return `${sign}${digits}${"0".repeat(-value.scale)}`
  }
  const padded = digits.padStart(value.scale + 1, "0")
  return `${sign}${padded.slice(0, -value.scale)}.${padded.slice(-value.scale)}`
}

/**
 * Prints a literal. Negative numbers print with a leading `-`: an enclosing
 * expression printer should treat them as unary minus.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: Literal): Doc.Doc =>
  Match.valueTags(self, {
    CharConstant: (node) => Doc.text(Strings.character(node.value.value)),
    StringConstant: printString,
    IntegerConstant: printInteger,
    RealConstant: (node) => Doc.text(`${CoreLiteral.floatText(node.value.value)}${node.type === "float" ? "f" : ""}`),
    DecimalConstant: (node) => Doc.text(`${decimalText(node.value)}m`),
    BooleanConstant: (node) => Doc.text(node.value.value ? "true" : "false"),
    NullConstant: () => Doc.text("null")
  })
