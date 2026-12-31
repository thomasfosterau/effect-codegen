import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-kotlin/Literal"
import * as KotlinPrinter from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as KotlinSyntax from "./utils/KotlinSyntax.ts"

const print = (literal: Literal.Literal | Ast.StringTemplate): string =>
  Printer.print(KotlinPrinter.expression(literal))

// Reads a printed string literal back, following the Kotlin specification's
// escapes and the template entries the printer writes into raw strings.
const shortEscapes = HashMap.make(["n", "\n"], ["r", "\r"], ["t", "\t"], ["b", "\b"])

const unescape = (body: string): string =>
  body.replace(/\\(u[0-9A-Fa-f]{4}|.)/g, (_, escape: string) =>
    escape.length === 5
      ? String.fromCharCode(Number.parseInt(escape.slice(1), 16))
      : Option.getOrElse(HashMap.get(shortEscapes, escape), () => escape)
  )

const readBack = (printed: string): string =>
  printed.startsWith('"""')
    ? printed
        .slice(3, -3)
        .replace(/\$\{('.'|"(?:[^"\\]|\\.)*")\}/gu, (_, entry: string) =>
          entry.startsWith("'") ? entry.slice(1, -1) : unescape(entry.slice(1, -1))
        )
    : unescape(printed.slice(1, -1))

// Every string the printer has to take care with.
const edgeCases = [
  "",
  "plain",
  'say "hi"',
  "back\\slash",
  "line\nbreak",
  "crlf\r\n",
  "tab\tand\bbackspace",
  "$money and ${template} and $`tick` and $1 and $ alone",
  "trailing $",
  'one " two "" three """ four """" five """"""',
  'ends with a quote"',
  'ends with two quotes""',
  "\u0000 nul \u001b escape \u007f del \u00a0 nbsp \u200b zwsp \u2028 ls \uFEFF bom",
  "é ü 日本 😀 👩\u200D👩\u200D👧 \u{10FFFF}",
  "\u{F0000} private use"
]

// Tests run concurrently, so each asserts through its own `expect`: a snapshot
// taken through the global one can land on another test.
describe("string literals", () => {
  it("escapes what a quoted string can't hold", ({ expect }) => {
    expect(Array.map(edgeCases, (value) => print(Ast.string(value)))).toMatchSnapshot()
  })

  it("writes what a raw string can't hold as template entries", ({ expect }) => {
    expect(Array.map(edgeCases, (value) => print(Ast.string(value, { raw: true })))).toMatchSnapshot()
  })

  it("reads back every edge case as the same value", ({ expect }) => {
    Array.forEach(edgeCases, (value) => {
      expect(readBack(print(Ast.string(value)))).toBe(value)
      expect(readBack(print(Ast.string(value, { raw: true })))).toBe(value)
    })
  })

  // Lone surrogates aren't string literal values.
  it.prop("reads back any string as the same value", [Schema.String, Schema.Boolean], ([value, raw]) =>
    /\p{Cs}/u.test(value) ? undefined : readBack(print(Ast.string(value, { raw }))) === value
  )

  it("prints raw strings across lines without indenting them", ({ expect }) => {
    const doc = Doc.concat(
      Doc.text("val s ="),
      Doc.indent(Doc.concat(Doc.hardline, KotlinPrinter.expression(Ast.string("a\n  b", { raw: true }))))
    )
    expect(Printer.print(doc)).toBe('val s =\n  """a\n  b"""')
  })

  it("refuses lone surrogates", ({ expect }) => {
    expect(() => Ast.string("\uD800")).toThrow("Schema validation failed")
  })
})

describe("character literals", () => {
  it("escapes quotes, backslashes and invisible characters", ({ expect }) => {
    expect(
      Array.map(["a", "'", '"', "$", "\\", "\n", "\t", "\u0000", "é", "\uFFFF"], (character) =>
        print(Literal.char(character))
      )
    ).toEqual(["'a'", "'\\''", "'\"'", "'$'", "'\\\\'", "'\\n'", "'\\t'", "'\\u0000'", "'é'", "'\\uFFFF'"])
  })

  it("refuses characters outside the Basic Multilingual Plane", ({ expect }) => {
    expect(() => Literal.char("😀")).toThrow("Schema validation failed")
  })
})

describe("integer literals", () => {
  it("prints each radix and suffix", ({ expect }) => {
    expect(
      Array.map(
        [
          Literal.integer(0n),
          Literal.integer(42n),
          Literal.integer(-7n),
          Literal.integer(255n, { radix: "hexadecimal" }),
          Literal.integer(-255n, { radix: "hexadecimal", suffix: "L" }),
          Literal.integer(5n, { radix: "binary" }),
          Literal.integer(3_000_000_000n),
          Literal.integer(1n, { suffix: "L" }),
          Literal.integer(1n, { suffix: "u" }),
          Literal.integer(2n ** 64n - 1n, { radix: "hexadecimal", suffix: "uL" }),
          Literal.integer(2n ** 63n - 1n)
        ],
        print
      )
    ).toEqual([
      "0",
      "42",
      "-7",
      "0xFF",
      "-0xFFL",
      "0b101",
      "3000000000",
      "1L",
      "1u",
      "0xFFFFFFFFFFFFFFFFuL",
      "9223372036854775807"
    ])
  })

  it("refuses values outside the range their suffix allows", ({ expect }) => {
    expect(print(Literal.integer(-(2n ** 63n - 1n)))).toBe("-9223372036854775807")
    expect(() => Literal.integer(-(2n ** 63n))).toThrow("Schema validation failed")
    expect(() => Literal.integer(2n ** 63n, { suffix: "L" })).toThrow("Schema validation failed")
    expect(() => Literal.integer(-1n, { suffix: "u" })).toThrow("Schema validation failed")
    expect(() => Literal.integer(2n ** 64n, { suffix: "uL" })).toThrow("Schema validation failed")
  })
})

describe("floating-point literals", () => {
  it("prints the shortest text that reads back, always as a float", ({ expect }) => {
    expect(
      Array.map(
        [
          Literal.float(1),
          Literal.float(0.1),
          Literal.float(-0),
          Literal.float(1e21),
          Literal.float(5e-7),
          Literal.float(Number.MAX_VALUE),
          Literal.float(Number.MIN_VALUE),
          Literal.float(1.5, { type: "Float" }),
          Literal.float(3.4028234663852886e38, { type: "Float" })
        ],
        print
      )
    ).toEqual([
      "1.0",
      "0.1",
      "-0.0",
      "1e+21",
      "5e-7",
      "1.7976931348623157e+308",
      "5e-324",
      "1.5f",
      "3.4028234663852886e+38f"
    ])
  })

  it("refuses Float values out of Float's range", ({ expect }) => {
    expect(print(Literal.float(-3.4028234663852886e38, { type: "Float" }))).toBe("-3.4028234663852886e+38f")
    expect(print(Literal.float(1e39))).toBe("1e+39")
    expect(() => Literal.float(1e39, { type: "Float" })).toThrow("Schema validation failed")
  })
})

describe("other literals", () => {
  it("prints booleans and null", ({ expect }) => {
    expect(Array.map([Literal.boolean(true), Literal.boolean(false), Literal.nullConstant], print)).toEqual([
      "true",
      "false",
      "null"
    ])
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "parses every literal the printer writes",
    (ctx) => {
      const literals: ReadonlyArray<Literal.Literal | Ast.StringTemplate> = [
        ...Array.flatMap(edgeCases, (value) => [Ast.string(value), Ast.string(value, { raw: true })]),
        ...Array.map(["a", "'", '"', "$", "\\", "\n", "\u0000", "\uFFFF"], Literal.char),
        Literal.integer(-(2n ** 63n - 1n), { suffix: "L" }),
        Literal.integer(0xffn, { radix: "hexadecimal", suffix: "u" }),
        Literal.integer(2n ** 64n - 1n, { radix: "binary", suffix: "uL" }),
        Literal.float(1e21),
        Literal.float(5e-7),
        Literal.float(-0),
        Literal.float(1e21, { type: "Float" }),
        Literal.boolean(true),
        Literal.nullConstant
      ]
      const source = Array.map(literals, (literal, index) => `val v${index} = ${print(literal)}`).join("\n")
      return KotlinSyntax.check(ctx, { "literals.kt": source })
    },
    KotlinSyntax.timeout
  )
})
