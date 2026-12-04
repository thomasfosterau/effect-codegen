/**
 * TypeScript and JavaScript literals (strings, numbers, bigints, booleans,
 * `null` and regular expressions), and how template literal text is
 * written. Template literals with substitutions are `Ast` nodes, since they
 * hold expressions.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as HashMap from "effect/HashMap"
import * as Match from "effect/Match"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

/**
 * Which quote a string literal is written with.
 *
 * @since 0.0.0
 * @category models
 */
export const Quote = Schema.Literals(["double", "single"])

/**
 * @since 0.0.0
 * @category models
 */
export type Quote = typeof Quote.Type

/**
 * A string literal, `"text"` or `'text'`. Any string can be written, lone
 * surrogates included: whatever isn't printable is escaped.
 *
 * @since 0.0.0
 * @category models
 */
export class StringLiteral extends Schema.TaggedClass<StringLiteral, { readonly StringLiteral: unique symbol }>()(
  "StringLiteral",
  {
    value: Schema.String,
    quote: Quote
  }
) {}

/**
 * How an integer is written. Only integers can be written in a radix other
 * than ten.
 *
 * @since 0.0.0
 * @category models
 */
export const Radix = Schema.Literals(["decimal", "hexadecimal", "octal", "binary"])

/**
 * @since 0.0.0
 * @category models
 */
export type Radix = typeof Radix.Type

/**
 * A number literal. `NaN` and the infinities have no literal (write the
 * `NaN` and `Infinity` globals). A negative value prints with a leading `-`,
 * which JavaScript parses as the unary minus operator.
 *
 * @since 0.0.0
 * @category models
 */
export class NumericLiteral extends Schema.TaggedClass<NumericLiteral, { readonly NumericLiteral: unique symbol }>()(
  "NumericLiteral",
  Schema.Struct({
    value: Schema.Finite,
    radix: Radix
  }).check(
    Schema.makeFilter(
      (self) => self.radix === "decimal" || Number.isInteger(self.value) || "only an integer can have a radix",
      {
        identifier: "TypeScriptNumericRadix",
        title: "TypeScript numeric radix",
        description: "a number that its radix can write"
      }
    )
  )
) {}

/**
 * A bigint literal, `10n`. A negative value prints with a leading `-`.
 *
 * @since 0.0.0
 * @category models
 */
export class BigIntLiteral extends Schema.TaggedClass<BigIntLiteral, { readonly BigIntLiteral: unique symbol }>()(
  "BigIntLiteral",
  {
    value: Schema.BigInt,
    radix: Radix
  }
) {}

/**
 * `true` or `false`.
 *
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
 * `null`.
 *
 * @since 0.0.0
 * @category models
 */
export class NullLiteral extends Schema.TaggedClass<NullLiteral, { readonly NullLiteral: unique symbol }>()(
  "NullLiteral",
  {}
) {}

const compiles = (pattern: string, flags: string): Result.Result<RegExp, unknown> =>
  Result.try(() => new RegExp(pattern, flags))

/**
 * A regular expression literal, `/pattern/flags`. The pattern and flags must
 * be accepted by the JavaScript engine that builds the node; the printer
 * writes the pattern the way the engine's `RegExp.prototype.source` does,
 * escaping `/` and line breaks.
 *
 * @since 0.0.0
 * @category models
 */
export class RegularExpressionLiteral extends Schema.TaggedClass<
  RegularExpressionLiteral,
  { readonly RegularExpressionLiteral: unique symbol }
>()(
  "RegularExpressionLiteral",
  Schema.Struct({
    pattern: Schema.String,
    flags: Schema.String
  }).check(
    Schema.makeFilter(
      (self) => Result.isSuccess(compiles(self.pattern, self.flags)) || "not a valid regular expression",
      {
        identifier: "TypeScriptRegularExpression",
        title: "TypeScript regular expression",
        description: "a pattern and flags that make a valid regular expression"
      }
    )
  )
) {}

/**
 * Any literal.
 *
 * @since 0.0.0
 * @category models
 */
export const Literal = Schema.Union([
  StringLiteral,
  NumericLiteral,
  BigIntLiteral,
  BooleanLiteral,
  NullLiteral,
  RegularExpressionLiteral
])

/**
 * @since 0.0.0
 * @category models
 */
export type Literal = typeof Literal.Type

/**
 * A string literal, in double quotes unless the options say otherwise.
 *
 * @since 0.0.0
 * @category constructors
 */
export const string = (value: string, options?: { readonly quote?: Quote }): StringLiteral =>
  new StringLiteral({ value, quote: options?.quote ?? "double" })

/**
 * A number literal, in decimal unless the options say otherwise.
 *
 * @since 0.0.0
 * @category constructors
 */
export const number = (value: number, options?: { readonly radix?: Radix }): NumericLiteral =>
  new NumericLiteral({ value, radix: options?.radix ?? "decimal" })

/**
 * A bigint literal, in decimal unless the options say otherwise.
 *
 * @since 0.0.0
 * @category constructors
 */
export const bigint = (value: bigint, options?: { readonly radix?: Radix }): BigIntLiteral =>
  new BigIntLiteral({ value, radix: options?.radix ?? "decimal" })

/**
 * @since 0.0.0
 * @category constructors
 */
export const boolean = (value: boolean): BooleanLiteral => new BooleanLiteral({ value })

/**
 * @since 0.0.0
 * @category constructors
 */
export const nullLiteral: NullLiteral = new NullLiteral({})

/**
 * A regular expression literal, with no flags unless given.
 *
 * @since 0.0.0
 * @category constructors
 */
export const regularExpression = (pattern: string, flags = ""): RegularExpressionLiteral =>
  new RegularExpressionLiteral({ pattern, flags })

// Lone surrogates can't be encoded in a UTF-8 source file, so they are
// escaped along with everything invisible.
const isPrintable = (char: string): boolean => CoreLiteral.isPrintable(char) && !/^\p{Cs}$/u.test(char)

const unicode = (codePoint: number): string =>
  codePoint <= 0xffff
    ? `\\u${codePoint.toString(16).toUpperCase().padStart(4, "0")}`
    : `\\u{${codePoint.toString(16).toUpperCase()}}`

// `\0` isn't used: before a digit it would read as a legacy octal escape.
const commonEscapes: ReadonlyArray<readonly [string, string]> = [
  ["\\", "\\\\"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
  ["\b", "\\b"],
  ["\f", "\\f"],
  ["\v", "\\v"]
]

const escapers: Record<Quote, CoreLiteral.Escaper> = {
  double: { quote: '"', escapes: HashMap.make(...commonEscapes, ['"', '\\"']), unicode, isPrintable },
  single: { quote: "'", escapes: HashMap.make(...commonEscapes, ["'", "\\'"]), unicode, isPrintable }
}

// Template literals keep line feeds as they are. A carriage return would be
// normalised to a line feed, so it is escaped.
const templateEscaper: CoreLiteral.Escaper = {
  quote: "",
  escapes: HashMap.make(...commonEscapes.filter(([char]) => char !== "\n"), ["`", "\\`"]),
  unicode,
  isPrintable: (char) => char === "\n" || isPrintable(char)
}

const substitutionStart = /\$\{/g

/**
 * Writes text for a template literal span, without the backticks: `` ` ``,
 * `\` and a `$` before `{` are escaped, and so is anything invisible. Line
 * feeds are written as they are, so a multi-line template stays on several
 * lines.
 *
 * @since 0.0.0
 * @category printing
 */
export const templateText = (value: string): string =>
  CoreLiteral.quote(templateEscaper, value).replace(substitutionStart, () => "\\${")

const radixPrefix: Record<Radix, string> = { decimal: "", hexadecimal: "0x", octal: "0o", binary: "0b" }
const radixBase: Record<Radix, number> = { decimal: 10, hexadecimal: 16, octal: 8, binary: 2 }

const integerText = (value: bigint, radix: Radix): string => {
  const magnitude = (value < 0n ? -value : value).toString(radixBase[radix]).toUpperCase()
  return `${value < 0n ? "-" : ""}${radixPrefix[radix]}${magnitude}`
}

const numberText = (self: NumericLiteral): string =>
  self.radix === "decimal"
    ? Object.is(self.value, -0)
      ? "-0"
      : String(self.value)
    : integerText(BigInt(self.value), self.radix)

/**
 * Whether a literal prints with a leading `-`, so an enclosing expression
 * printer can treat it as unary minus.
 *
 * @since 0.0.0
 * @category predicates
 */
export const isNegative = (self: Literal): boolean =>
  Match.valueTags(self, {
    NumericLiteral: (node) => node.value < 0 || Object.is(node.value, -0),
    BigIntLiteral: (node) => node.value < 0n,
    StringLiteral: () => false,
    BooleanLiteral: () => false,
    NullLiteral: () => false,
    RegularExpressionLiteral: () => false
  })

/**
 * Prints a literal. Negative numbers print with a leading `-` (see
 * {@link isNegative}).
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: Literal): Doc.Doc =>
  Match.valueTags(self, {
    StringLiteral: (node) => Doc.text(CoreLiteral.quote(escapers[node.quote], node.value)),
    NumericLiteral: (node) => Doc.text(numberText(node)),
    BigIntLiteral: (node) => Doc.text(`${integerText(node.value, node.radix)}n`),
    BooleanLiteral: (node) => Doc.text(node.value ? "true" : "false"),
    NullLiteral: () => Doc.text("null"),
    RegularExpressionLiteral: (node) => Doc.text(`/${new RegExp(node.pattern, node.flags).source}/${node.flags}`)
  })
