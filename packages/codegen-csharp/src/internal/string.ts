// How C# writes the text of string literals in each form, shared by plain and
// interpolated strings.
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"

// `\e` is C# 13 only, so the escape character goes through `\u001B` like any
// other unprintable one.
const shortEscapes: ReadonlyArray<readonly [string, string]> = [
  ["\\", "\\\\"],
  ["\0", "\\0"],
  ["\u0007", "\\a"],
  ["\b", "\\b"],
  ["\f", "\\f"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
  ["\v", "\\v"]
]

const unicode = CoreLiteral.utf16Unicode("\\u")

const braces: ReadonlyArray<readonly [string, string]> = [
  ["{", "{{"],
  ["}", "}}"]
]

const escaper = (quote: string, extra: ReadonlyArray<readonly [string, string]>): CoreLiteral.Escaper => ({
  quote: "",
  escapes: HashMap.make(...shortEscapes, [quote, `\\${quote}`], ...extra),
  unicode,
  isPrintable: CoreLiteral.isPrintable
})

const stringEscaper = escaper('"', [])
const interpolatedEscaper = escaper('"', braces)

/** A character literal, quotes included. */
export const character = (value: string): string => `'${CoreLiteral.quote(escaper("'", []), value)}'`

/**
 * The text of a regular string, without its quotes. An interpolated string
 * also doubles its braces.
 */
export const regular = (value: string, interpolated: boolean): string =>
  CoreLiteral.quote(interpolated ? interpolatedEscaper : stringEscaper, value)

// Verbatim and raw strings have no escapes, so they can hold only what
// survives being written into a source file as is.
const unwritable = (text: string): boolean => text !== "\n" && text !== "\t" && !CoreLiteral.isPrintable(text)

const hasUnwritable = (value: string): boolean => Array.some(Array.fromIterable(value), unwritable)

/** Whether a verbatim string (`@"…"`) can hold `value`. */
export const verbatimWritable = (value: string): boolean => !hasUnwritable(value)

/**
 * The text of a verbatim string, without its quotes: quotes doubled, and
 * braces too when it is interpolated. Line breaks stay in the text, so
 * indentation never reaches the value.
 */
export const verbatim = (value: string, interpolated: boolean): string => {
  const quoted = value.replace(/"/g, '""')
  return interpolated ? quoted.replace(/[{}]/g, (brace) => brace + brace) : quoted
}

const longestRun = (value: string, runs: RegExp): number =>
  Array.reduce(value.match(runs) ?? [], 0, (max, run) => Math.max(max, run.length))

// The printer may trim trailing whitespace, and a raw string's closing line
// sets the indentation removed from every line.
const trailingWhitespace = /[ \t](?:\n|$)/

/** How many braces open a hole in an interpolated raw string holding `text`. */
export const rawBraces = (text: string): number => longestRun(text, /\{+|\}+/g) + 1

/**
 * Whether a raw string holding `value` must span lines: one on a single
 * line can't hold a line break, or start or end with a quote, which would
 * read as part of a delimiter.
 */
export const rawIsMultiLine = (value: string): boolean => /\n|^"|"$/.test(value)

/**
 * Whether a raw string (`"""…"""`) can hold `value`: it must be non-empty
 * and writable as is, and if it spans lines, no line may end in whitespace.
 */
export const rawWritable = (value: string): boolean =>
  value !== "" && !hasUnwritable(value) && !(rawIsMultiLine(value) && trailingWhitespace.test(value))

/** The quotes delimiting a raw string: more than any run of quotes inside. */
export const rawQuotes = (value: string): string => '"'.repeat(Math.max(3, longestRun(value, /"+/g) + 1))

/**
 * A raw string's body between its delimiters: on one line, or line by line
 * between line breaks. The lines take the enclosing indentation, as does the
 * closing delimiter, which C# removes from every line.
 */
export const rawBody = (parts: ReadonlyArray<Doc.Doc>, multiLine: boolean): Doc.Doc =>
  multiLine ? Doc.concat(Doc.hardline, ...parts, Doc.hardline) : Doc.concat(...parts)

/** Splits raw text at its line breaks, which become hard lines. */
export const rawLines = (text: string): Doc.Doc =>
  Doc.join(
    Array.map(text.split("\n"), (line) => Doc.text(line)),
    Doc.hardline
  )
