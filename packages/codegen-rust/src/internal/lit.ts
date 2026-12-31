// Literal text for Rust's quoted literals, raw forms and number bases.
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"

const shortEscapes = [
  ["\\", "\\\\"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
  ["\0", "\\0"]
] as const

const escaper = (quote: string): Literal.Escaper => ({
  quote,
  escapes: HashMap.make([quote, `\\${quote}`], ...shortEscapes),
  unicode: Literal.bracedUnicode("\\u{", "}"),
  isPrintable: Literal.isPrintable
})

const stringEscaper = escaper('"')
const charEscaper = escaper("'")

export const str = (value: string): string => Literal.quote(stringEscaper, value)

export const charLit = (value: string): string => Literal.quote(charEscaper, value)

const hex2 = (count: number): string => count.toString(16).toUpperCase().padStart(2, "0")

const byteText = (quote: string) => {
  const escapes = HashMap.make([quote, `\\${quote}`], ...shortEscapes)
  return (byte: number): string => {
    const ascii = String.fromCharCode(byte)
    return Option.getOrElse(HashMap.get(escapes, ascii), () =>
      byte >= 0x20 && byte < 0x7f ? ascii : `\\x${hex2(byte)}`
    )
  }
}

const byteInString = byteText('"')

export const byteStr = (bytes: ReadonlyArray<number>): string => `b"${Array.map(bytes, byteInString).join("")}"`

export const byte = (value: number): string => `b'${byteText("'")(value)}'`

// Rust allows at most 255 `#`s around a raw literal.
const maxHashes = 255

// Raw literals can't escape anything, so take only text that reads the same
// raw: no carriage returns (never allowed) and nothing invisible.
const rawSafe = (char: string): boolean =>
  char === "\n" || char === "\t" || (char !== "\r" && Literal.isPrintable(char))

/**
 * Writes `value` as a raw literal after `prefix` (`r`, `br`, `cr`), with just
 * enough `#`s that no `"` inside it closes the literal; `None` when it can't
 * be written raw.
 */
export const raw = (prefix: string, value: string): Option.Option<string> => {
  if (!Array.every(Array.fromIterable(value), rawSafe)) return Option.none()
  const runs = Array.map(globalThis.Array.from(value.matchAll(/"(#*)/g)), (match) => (match[1] ?? "").length + 1)
  const hashes = Array.reduce(runs, 0, (max, run) => Math.max(max, run))
  return hashes > maxHashes
    ? Option.none()
    : Option.some(`${prefix}${"#".repeat(hashes)}"${value}"${"#".repeat(hashes)}`)
}

const radix = { decimal: 10, hex: 16, octal: 8, binary: 2 } as const
const radixPrefix = { decimal: "", hex: "0x", octal: "0o", binary: "0b" } as const

export const int = (value: bigint, base: keyof typeof radix): string =>
  `${radixPrefix[base]}${value.toString(radix[base]).toUpperCase()}`

export const float = Literal.floatText
