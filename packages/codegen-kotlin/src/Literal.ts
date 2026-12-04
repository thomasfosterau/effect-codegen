/**
 * Kotlin literals: string templates (escaped and raw), characters, integers,
 * floating-point numbers, booleans and `null`, and how each is written.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as HashMap from "effect/HashMap"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"

/**
 * A part of a string template. Literal text for now; expression entries
 * (`$name`, `${expr}`) come with expressions.
 *
 * @since 0.0.0
 * @category models
 */
export const StringTemplateEntry = Schema.Union([CoreLiteral.StringLiteral])

/**
 * @since 0.0.0
 * @category models
 */
export type StringTemplateEntry = typeof StringTemplateEntry.Type

/**
 * A string literal (`"…"`) or, when `raw`, a raw string (`"""…"""`). Any text
 * prints: characters a raw string can't hold are written as template entries
 * such as `${'$'}`.
 *
 * @since 0.0.0
 * @category models
 */
export class StringTemplate extends Schema.TaggedClass<StringTemplate, { readonly StringTemplate: unique symbol }>()(
  "StringTemplate",
  {
    entries: Schema.Array(StringTemplateEntry),
    raw: Schema.Boolean
  }
) {}

const isBmp = (s: string): boolean => (s.codePointAt(0) ?? 0) <= 0xffff

/**
 * A character literal (`'c'`). A Kotlin `Char` is one UTF-16 code unit, so
 * the value must be in the Basic Multilingual Plane.
 *
 * @since 0.0.0
 * @category models
 */
export class CharConstant extends Schema.TaggedClass<CharConstant, { readonly CharConstant: unique symbol }>()(
  "CharConstant",
  {
    value: CoreLiteral.CharLiteral.check(
      Schema.makeFilter((c) => isBmp(c.value) || "a Kotlin Char must be in the Basic Multilingual Plane", {
        identifier: "KotlinChar",
        title: "Kotlin Char",
        description: "a character in the Basic Multilingual Plane"
      })
    )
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
 * An integer literal's suffix: `L` for `Long`, `u` for an unsigned type,
 * `uL` for `ULong`, or none.
 *
 * @since 0.0.0
 * @category models
 */
export const IntegerSuffix = Schema.Literals(["none", "L", "u", "uL"])

/**
 * @since 0.0.0
 * @category models
 */
export type IntegerSuffix = typeof IntegerSuffix.Type

const maxLong = 2n ** 63n - 1n
const maxULong = 2n ** 64n - 1n

const integerInRange = ({ suffix, value }: { readonly suffix: IntegerSuffix; readonly value: bigint }) =>
  suffix === "u" || suffix === "uL"
    ? (value >= 0n && value <= maxULong) || "an unsigned literal must be between 0 and ULong.MAX_VALUE"
    : (value >= -maxLong && value <= maxLong) ||
      "a signed literal's magnitude must be at most Long.MAX_VALUE (write Long.MIN_VALUE as a constant)"

/**
 * An integer literal. A negative value prints with a leading `-`, which
 * Kotlin parses as the unary minus operator, so its magnitude must fit:
 * `Long.MIN_VALUE` has no literal.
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
    Schema.makeFilter((self) => integerInRange({ suffix: self.suffix, value: self.value.value }), {
      identifier: "KotlinIntegerRange",
      title: "Kotlin integer range",
      description: "an integer that fits the type its suffix names"
    })
  )
) {}

const maxFloat = 3.4028234663852886e38

/**
 * A floating-point literal: a `Double`, or a `Float` (printed with `f`),
 * whose value must be within `Float`'s range. A `Float` value prints as the
 * shortest `Double` text, which Kotlin rounds to the nearest `Float`.
 *
 * @since 0.0.0
 * @category models
 */
export class FloatConstant extends Schema.TaggedClass<FloatConstant, { readonly FloatConstant: unique symbol }>()(
  "FloatConstant",
  Schema.Struct({
    value: CoreLiteral.FloatLiteral,
    type: Schema.Literals(["Double", "Float"])
  }).check(
    Schema.makeFilter(
      (self) =>
        self.type === "Double" || Math.abs(self.value.value) <= maxFloat || "a Float literal must fit in a Float",
      {
        identifier: "KotlinFloatRange",
        title: "Kotlin float range",
        description: "a floating-point value that fits its type"
      }
    )
  )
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
 * Any Kotlin literal.
 *
 * @since 0.0.0
 * @category models
 */
export const Literal = Schema.Union([
  StringTemplate,
  CharConstant,
  IntegerConstant,
  FloatConstant,
  BooleanConstant,
  NullConstant
])

/**
 * @since 0.0.0
 * @category models
 */
export type Literal = typeof Literal.Type

/**
 * A string literal holding `value`, escaped or raw.
 *
 * @since 0.0.0
 * @category constructors
 */
export const string = (value: string, options?: { readonly raw?: boolean }): StringTemplate =>
  new StringTemplate({ entries: [new CoreLiteral.StringLiteral({ value })], raw: options?.raw ?? false })

/**
 * @since 0.0.0
 * @category constructors
 */
export const char = (value: string): CharConstant => new CharConstant({ value: new CoreLiteral.CharLiteral({ value }) })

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
 * A `Double` literal, or a `Float` one with `{ type: "Float" }`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const float = (value: number, options?: { readonly type?: "Double" | "Float" }): FloatConstant =>
  new FloatConstant({ value: new CoreLiteral.FloatLiteral({ value }), type: options?.type ?? "Double" })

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

// Kotlin has no `\f`, `\0` or `\x` escapes: everything else unprintable is `\uXXXX`.
const commonEscapes: ReadonlyArray<readonly [string, string]> = [
  ["\\", "\\\\"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
  ["\b", "\\b"]
]

const unicode = CoreLiteral.utf16Unicode("\\u")

// Quotes are added by the printers, so a template's entries can be escaped one by one.
const stringEscaper: CoreLiteral.Escaper = {
  quote: "",
  escapes: HashMap.make(...commonEscapes, ['"', '\\"'], ["$", "\\$"]),
  unicode,
  isPrintable: CoreLiteral.isPrintable
}

const charEscaper: CoreLiteral.Escaper = {
  quote: "'",
  escapes: HashMap.make(...commonEscapes, ["'", "\\'"]),
  unicode,
  isPrintable: CoreLiteral.isPrintable
}

// A `$` starts a template entry before an identifier, a backtick or `{`.
const templateDollar = /\$(?=[\p{L}\p{Nl}_`{])/gu
// Three quotes in a row would close the string.
const tripleQuote = /"""/g
// A quote just before the closing `"""` would read as part of it.
const finalQuote = /"$/
// Raw strings have no escapes, and a carriage return wouldn't survive line ending normalisation.
const rawUnwritable = /[^\n\t]/gu

// Replacements go through functions: `$'` in a replacement string is a pattern.
const dollarEntry = "${'$'}"
const quoteEntry = `\${'"'}`

const rawText = (value: string): string =>
  value
    .replace(templateDollar, () => dollarEntry)
    .replace(tripleQuote, () => `""${quoteEntry}`)
    .replace(finalQuote, () => quoteEntry)
    .replace(rawUnwritable, (c) =>
      c === "\r" || !CoreLiteral.isPrintable(c) ? `\${"${CoreLiteral.quote(stringEscaper, c)}"}` : c
    )

const printStringTemplate = (self: StringTemplate): Doc.Doc => {
  const text = self.entries.map((entry) => entry.value).join("")
  return Doc.text(self.raw ? `"""${rawText(text)}"""` : `"${CoreLiteral.quote(stringEscaper, text)}"`)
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

/**
 * Prints a literal. Negative numbers print with a leading `-`: an enclosing
 * expression printer should treat them as unary minus.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: Literal): Doc.Doc =>
  Match.valueTags(self, {
    StringTemplate: printStringTemplate,
    CharConstant: (node) => Doc.text(CoreLiteral.quote(charEscaper, node.value.value)),
    IntegerConstant: printInteger,
    FloatConstant: (node) => Doc.text(`${CoreLiteral.floatText(node.value.value)}${node.type === "Float" ? "f" : ""}`),
    BooleanConstant: (node) => Doc.text(node.value.value ? "true" : "false"),
    NullConstant: () => Doc.text("null")
  })
