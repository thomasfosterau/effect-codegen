import { describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Literal from "@thomasfosterau/effect-codegen-typescript/Literal"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (literal: Literal.Literal): string => Printer.print(Literal.print(literal))

// Every string the printer has to take care with.
const edgeCases = [
  "",
  "plain",
  `say "hi" and 'bye'`,
  "back\\slash",
  "line\nbreak",
  "crlf\r\n",
  "tab\t backspace\b form feed\f vertical tab\v",
  "\u0000 nul then digit \u00001 \u001b escape \u007f del",
  "\u00a0 nbsp \u200b zwsp \u2028 line separator \u2029 paragraph separator \uFEFF bom",
  "é ü 日本 😀 👩\u200D👩\u200D👧 \u{10FFFF}",
  "\u{F0000} private use",
  "lone \uD800 high and \uDC00 low surrogates",
  "`backtick` and ${template} and $ alone and trailing $"
]

// Tests run concurrently, so each asserts through its own `expect`: a snapshot
// taken through the global one can land on another test.
describe("string literals", () => {
  it("escapes what a quoted string can't hold", ({ expect }) => {
    expect(Array.map(edgeCases, (value) => print(Literal.string(value)))).toMatchSnapshot()
  })

  it("reads back every edge case as the same value, in either quote", ({ expect }) => {
    Array.forEach(edgeCases, (value) => {
      expect(TypeScriptSyntax.literalValue(print(Literal.string(value)))).toEqual(Option.some(value))
      expect(TypeScriptSyntax.literalValue(print(Literal.string(value, { quote: "single" })))).toEqual(
        Option.some(value)
      )
    })
  })

  it.prop("reads back any string as the same value", [Schema.String, Schema.Boolean], ([value, single]) =>
    Option.contains(
      TypeScriptSyntax.literalValue(print(Literal.string(value, { quote: single ? "single" : "double" }))),
      value
    )
  )

  it("escapes only the quote it is written with", ({ expect }) => {
    expect(print(Literal.string(`'"`))).toBe(`"'\\""`)
    expect(print(Literal.string(`'"`, { quote: "single" }))).toBe(`'\\'"'`)
  })
})

const template = (value: string): string => `\`${Literal.templateText(value)}\``

describe("template text", () => {
  it("escapes backticks, backslashes and substitution starts", ({ expect }) => {
    expect(Array.map(edgeCases, template)).toMatchSnapshot()
  })

  it("reads back every edge case as the same value", ({ expect }) => {
    Array.forEach(edgeCases, (value) => {
      expect(TypeScriptSyntax.literalValue(template(value))).toEqual(Option.some(value))
    })
  })

  it.prop("reads back any string as the same value", [Schema.String], ([value]) =>
    Option.contains(TypeScriptSyntax.literalValue(template(value)), value)
  )
})

describe("numeric literals", () => {
  const numbers = [
    0,
    -0,
    1,
    -1,
    1.5,
    0.1,
    1e21,
    1e-7,
    123456789.125,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_VALUE,
    Number.MIN_VALUE
  ]

  it("prints the shortest text that reads back as the same number", ({ expect }) => {
    expect(Array.map(numbers, (value) => print(Literal.number(value)))).toMatchSnapshot()
    Array.forEach(numbers, (value) => {
      expect(TypeScriptSyntax.literalValue(print(Literal.number(value)))).toEqual(Option.some(value))
    })
  })

  it("prints integers in each radix", ({ expect }) => {
    const radixes: ReadonlyArray<Literal.Radix> = ["decimal", "hexadecimal", "octal", "binary"]
    expect(Array.map(radixes, (radix) => print(Literal.number(255, { radix })))).toEqual([
      "255",
      "0xFF",
      "0o377",
      "0b11111111"
    ])
    expect(print(Literal.number(-255, { radix: "hexadecimal" }))).toBe("-0xFF")
    expect(print(Literal.number(2 ** 64, { radix: "hexadecimal" }))).toBe("0x10000000000000000")
  })

  it("refuses values that have no literal", ({ expect }) => {
    expect(() => Literal.number(Number.NaN)).toThrow()
    expect(() => Literal.number(Number.POSITIVE_INFINITY)).toThrow()
    expect(() => Literal.number(1.5, { radix: "hexadecimal" })).toThrow()
  })

  it.prop("reads back any finite number", [Schema.Finite], ([value]) =>
    Option.exists(TypeScriptSyntax.literalValue(print(Literal.number(value))), (read) => Object.is(read, value))
  )

  it("marks negative literals", ({ expect }) => {
    expect(Array.map([1, -1, -0, 0], (value) => Literal.isNegative(Literal.number(value)))).toEqual([
      false,
      true,
      true,
      false
    ])
    expect(Literal.isNegative(Literal.bigint(-1n))).toBe(true)
    expect(Literal.isNegative(Literal.string("-1"))).toBe(false)
  })
})

describe("bigint literals", () => {
  it("prints in each radix with the n suffix", ({ expect }) => {
    const big = 2n ** 70n + 1n
    expect([
      print(Literal.bigint(big)),
      print(Literal.bigint(big, { radix: "hexadecimal" })),
      print(Literal.bigint(-5n, { radix: "binary" })),
      print(Literal.bigint(8n, { radix: "octal" }))
    ]).toEqual(["1180591620717411303425n", "0x400000000000000001n", "-0b101n", "0o10n"])
  })

  it.prop("reads back any bigint", [Schema.BigInt], ([value]) =>
    Option.contains(TypeScriptSyntax.literalValue(print(Literal.bigint(value, { radix: "hexadecimal" }))), value)
  )
})

describe("other literals", () => {
  it("prints booleans and null", ({ expect }) => {
    expect([print(Literal.boolean(true)), print(Literal.boolean(false)), print(Literal.nullLiteral)]).toEqual([
      "true",
      "false",
      "null"
    ])
  })

  it("prints regular expressions, escaping slashes and line breaks", ({ expect }) => {
    const printed = Array.map(
      [
        Literal.regularExpression("a/b"),
        Literal.regularExpression("line\nbreak", "g"),
        Literal.regularExpression(""),
        Literal.regularExpression("[\\/]", "v"),
        Literal.regularExpression("(?<year>\\d{4})", "dgimsuy".replace("u", ""))
      ],
      print
    )
    expect(printed).toMatchSnapshot()
    expect(TypeScriptSyntax.errors({ "regex.ts": printed.map((regex) => `${regex};`).join("\n") })).toEqual([])
  })

  it("refuses invalid regular expressions", ({ expect }) => {
    expect(() => Literal.regularExpression("(")).toThrow()
    expect(() => Literal.regularExpression("a", "gg")).toThrow()
  })
})

describe("syntax", () => {
  it("parses every literal in a source file", ({ expect }) => {
    const literals: ReadonlyArray<Literal.Literal> = [
      ...Array.map(edgeCases, (value) => Literal.string(value)),
      Literal.number(1.5),
      Literal.number(-2),
      Literal.bigint(3n),
      Literal.boolean(true),
      Literal.nullLiteral,
      Literal.regularExpression("a+", "gi")
    ]
    const source = Array.map(literals, (literal, index) => `export const v${index} = ${print(literal)}`).join("\n")
    expect(TypeScriptSyntax.errors({ "literals.ts": source })).toEqual([])
  })
})
