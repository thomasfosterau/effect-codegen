import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as HashMap from "effect/HashMap"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

// `new` throws an opaque error; decoding the same fields shows why a value was refused.
const message = <A>(result: Result.Result<A, Schema.SchemaError>) =>
  Result.match(result, { onSuccess: () => "accepted", onFailure: (error) => error.message })
const decodeString = (value: string) =>
  message(Schema.decodeResult(Literal.StringLiteral)({ _tag: "StringLiteral", value }))
const decodeChar = (value: string) => message(Schema.decodeResult(Literal.CharLiteral)({ _tag: "CharLiteral", value }))

// Escapers shaped like Rust's and Kotlin's string literals.
const rustString: Literal.Escaper = {
  quote: '"',
  escapes: HashMap.make(['"', '\\"'], ["\\", "\\\\"], ["\n", "\\n"], ["\r", "\\r"], ["\t", "\\t"], ["\0", "\\0"]),
  unicode: Literal.bracedUnicode("\\u{", "}"),
  isPrintable: Literal.isPrintable
}

const rustChar: Literal.Escaper = {
  ...rustString,
  quote: "'",
  escapes: HashMap.make(["'", "\\'"], ["\\", "\\\\"], ["\n", "\\n"])
}

const kotlinString: Literal.Escaper = {
  quote: '"',
  escapes: HashMap.make(['"', '\\"'], ["\\", "\\\\"], ["\n", "\\n"], ["$", "\\$"]),
  unicode: Literal.utf16Unicode("\\u"),
  isPrintable: Literal.isPrintable
}

describe("Literal construction", () => {
  it("refuses a string with a lone surrogate", () => {
    expect(decodeString("a\uD800b")).toContain("a string literal must be well-formed Unicode")
    expect(decodeString("\uDC00")).toContain("a string literal must be well-formed Unicode")
    expect(decodeString("😀")).toBe("accepted")
  })

  it("takes exactly one scalar value for a character", () => {
    expect(decodeChar("😀")).toBe("accepted")
    expect(decodeChar("\n")).toBe("accepted")
    expect(decodeChar("")).toContain("exactly one Unicode scalar value")
    expect(decodeChar("ab")).toContain("exactly one Unicode scalar value")
    // e + combining acute: one grapheme, two scalar values.
    expect(decodeChar("e\u0301")).toContain("exactly one Unicode scalar value")
    expect(decodeChar("\uDC00")).toContain("exactly one Unicode scalar value")
  })

  it("refuses non-finite floats", () => {
    expect(() => new Literal.FloatLiteral({ value: Number.NaN })).toThrow("Schema validation failed")
    expect(() => new Literal.FloatLiteral({ value: Number.POSITIVE_INFINITY })).toThrow("Schema validation failed")
  })

  it("decodes any literal through the union", () => {
    const decode = Schema.decodeUnknownSync(Literal.Literal)
    expect(decode(new Literal.IntegerLiteral({ value: 2n ** 70n }))._tag).toBe("IntegerLiteral")
    expect(decode(new Literal.BooleanLiteral({ value: true }))._tag).toBe("BooleanLiteral")
  })
})

describe("Literal.quote", () => {
  it("passes printable text through", () => {
    expect(Literal.quote(rustString, "héllo, wörld 😀")).toBe('"héllo, wörld 😀"')
  })

  it("uses short escapes, including the quote", () => {
    expect(Literal.quote(rustString, 'say "hi"\\\n\t\0')).toMatchInlineSnapshot(`""say \\"hi\\"\\\\\\n\\t\\0""`)
  })

  it("escapes only the quote in use", () => {
    expect(Literal.quote(rustString, "it's")).toBe('"it\'s"')
    expect(Literal.quote(rustChar, "'")).toBe("'\\''")
    expect(Literal.quote(rustChar, '"')).toBe("'\"'")
  })

  it("writes invisible characters as unicode escapes", () => {
    // BEL, zero-width space, line separator, private use, a non-BMP private use code point.
    expect(Literal.quote(rustString, "\u0007\u200B\u2028\uE000\u{F0000}")).toBe(
      '"\\u{7}\\u{200B}\\u{2028}\\u{E000}\\u{F0000}"'
    )
  })

  it("splits astral code points into UTF-16 escapes where the language needs it", () => {
    expect(Literal.quote(kotlinString, "\u{F0000}\u0007")).toBe('"\\uDB80\\uDC00\\u0007"')
  })

  it("escapes language-specific characters such as Kotlin's `$`", () => {
    expect(Literal.quote(kotlinString, "${x}")).toBe('"\\${x}"')
  })

  it("quotes the empty string", () => {
    expect(Literal.quote(rustString, "")).toBe('""')
  })
})

describe("Literal number text", () => {
  it("writes integers in full, however large", () => {
    expect(Literal.integerText(0n)).toBe("0")
    expect(Literal.integerText(-42n)).toBe("-42")
    expect(Literal.integerText(2n ** 64n)).toBe("18446744073709551616")
  })

  it("always marks floats as floats", () => {
    expect(Literal.floatText(1)).toBe("1.0")
    expect(Literal.floatText(0)).toBe("0.0")
    expect(Literal.floatText(-0)).toBe("-0.0")
    expect(Literal.floatText(-2)).toBe("-2.0")
    expect(Literal.floatText(1.5)).toBe("1.5")
  })

  it("round-trips and keeps exponents readable", () => {
    expect(Literal.floatText(0.1 + 0.2)).toBe("0.30000000000000004")
    expect(Literal.floatText(1e21)).toBe("1e+21")
    expect(Literal.floatText(1e-7)).toBe("1e-7")
    expect(Literal.floatText(Number.MAX_VALUE)).toBe("1.7976931348623157e+308")
    expect(Literal.floatText(Number.MIN_VALUE)).toBe("5e-324")
  })
})
