import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Literal from "@thomasfosterau/effect-codegen-csharp/Literal"
import * as Array from "effect/Array"
import * as BigDecimal from "effect/BigDecimal"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Roslyn from "./utils/Roslyn.ts"

const message = <A>(result: Result.Result<A, Schema.SchemaError>) =>
  Result.match(result, { onSuccess: () => "accepted", onFailure: (error) => error.message })

const print = (literal: Literal.Literal): string => Printer.print(Literal.print(literal))

// Strings whose escaping is easy to get wrong.
const edgeCases: ReadonlyArray<string> = [
  "",
  "plain",
  'say "hi"',
  'one " two "" three """ four """" five',
  '"',
  'ends with a quote"',
  '"starts with a quote',
  "back\\slash and trailing \\",
  "{braces} and {{doubled}}",
  "line one\nline two",
  "\n\nblank lines\n\n",
  "trailing space \nend",
  "ends with a space ",
  "crlf\r\nline",
  "tab\tand\bbackspace and \fform feed and \vvertical tab",
  "nul \0 bell \u0007 escape \u001B delete \u007F",
  "  nbsp ​ zwsp   ls   ps ﻿ bom ­ shy",
  "é ü 日本 😀 👩‍👩‍👧 \u{10FFFF}",
  "\u{F0000} private use",
  "    indented\n\tindented with a tab"
]

const forms = Literal.StringForm.literals

// Lines of a program: a `string[]` of every literal, indented, so raw strings
// are checked against the indentation they're printed at.
const stringArray = (literals: ReadonlyArray<Literal.Literal>): Doc.Doc =>
  Doc.concat(
    Doc.text("string[] values ="),
    Doc.indent(
      Doc.concat(
        Doc.hardline,
        Doc.text("["),
        Doc.indent(
          Doc.concat(
            Doc.hardline,
            Doc.join(Array.map(literals, Literal.print), Doc.concat(Doc.text(","), Doc.hardline))
          )
        ),
        Doc.hardline,
        Doc.text("];")
      )
    )
  )

const codeUnits = (value: string): string =>
  Array.map(Array.fromIterable(value), (char) =>
    Array.map(Array.range(0, char.length - 1), (index) =>
      char.charCodeAt(index).toString(16).toUpperCase().padStart(4, "0")
    ).join(" ")
  ).join(" ")

const lines = (values: ReadonlyArray<string>): string => Array.map(values, (line) => `${line}\n`).join("")

// Tests run concurrently, so each asserts through its own `expect`: a snapshot
// taken through the global one can land on another test.
describe("string literals", () => {
  it("writes every edge case in every form", ({ expect }) => {
    expect(
      Array.map(forms, (form) => [form, Array.map(edgeCases, (value) => print(Literal.string(value, { form })))])
    ).toMatchSnapshot()
  })

  it("falls back to a regular string when the preferred form can't hold the value", ({ expect }) => {
    expect(
      Array.map(
        [
          ["verbatim", "tab\tis fine"],
          ["verbatim", "carriage\rreturn"],
          ["verbatim", "nul\0"],
          ["raw", ""],
          ["raw", "trailing \nspace"],
          ["raw", "nul\0"]
        ] as const,
        ([form, value]) => Literal.stringForm(Literal.string(value, { form }))
      )
    ).toEqual(["verbatim", "regular", "regular", "regular", "regular", "regular"])
  })

  it("indents a multi-line raw string with the code around it", ({ expect }) => {
    const doc = Doc.concat(
      Doc.text("var s ="),
      Doc.indent(Doc.concat(Doc.hardline, Literal.print(Literal.string('a\n  b\n"c"', { form: "raw" }))))
    )
    expect(Printer.print(doc)).toBe('var s =\n  """\n  a\n    b\n  "c"\n  """')
  })

  it("delimits a raw string with more quotes than any run inside it", ({ expect }) => {
    expect(print(Literal.string('a """" b', { form: "raw" }))).toBe('"""""a """" b"""""')
  })

  it("adds u8 to a UTF-8 string", ({ expect }) => {
    expect(Array.map(forms, (form) => print(Literal.string("bytes", { form, utf8: true })))).toEqual([
      '"bytes"u8',
      '@"bytes"u8',
      '"""bytes"""u8'
    ])
  })

  it("refuses lone surrogates", ({ expect }) => {
    expect(() => Literal.string("\uD800")).toThrow("Schema validation failed")
  })
})

describe("character literals", () => {
  it("escapes quotes, backslashes and invisible characters", ({ expect }) => {
    expect(
      Array.map(["a", "'", '"', "\\", "\n", "\t", "\0", "\u001B", "é", "￿"], (character) =>
        print(Literal.char(character))
      )
    ).toEqual(["'a'", "'\\''", "'\"'", "'\\\\'", "'\\n'", "'\\t'", "'\\0'", "'\\u001B'", "'é'", "'\\uFFFF'"])
  })

  it("refuses characters outside the Basic Multilingual Plane", ({ expect }) => {
    expect(() => Literal.char("😀")).toThrow("Schema validation failed")
  })
})

const integers = [
  Literal.integer(0n),
  Literal.integer(42n),
  Literal.integer(-7n),
  Literal.integer(255n, { radix: "hexadecimal" }),
  Literal.integer(-255n, { radix: "hexadecimal", suffix: "L" }),
  Literal.integer(5n, { radix: "binary" }),
  Literal.integer(3_000_000_000n),
  Literal.integer(1n, { suffix: "L" }),
  Literal.integer(1n, { suffix: "U" }),
  Literal.integer(2n ** 64n - 1n, { radix: "hexadecimal", suffix: "UL" }),
  Literal.integer(2n ** 63n - 1n),
  Literal.integer(-(2n ** 63n)),
  Literal.integer(-(2n ** 31n))
]

const decodeInteger = (value: bigint, radix: Literal.Radix, suffix: Literal.IntegerSuffix) =>
  message(
    Schema.decodeResult(Literal.IntegerConstant)({
      _tag: "IntegerConstant",
      value: { _tag: "IntegerLiteral", value },
      radix,
      suffix
    })
  )

describe("integer literals", () => {
  it("prints each radix and suffix", ({ expect }) => {
    expect(Array.map(integers, print)).toEqual([
      "0",
      "42",
      "-7",
      "0xFF",
      "-0xFFL",
      "0b101",
      "3000000000",
      "1L",
      "1U",
      "0xFFFFFFFFFFFFFFFFUL",
      "9223372036854775807",
      "-9223372036854775808",
      "-2147483648"
    ])
  })

  it("refuses values no integer type holds", ({ expect }) => {
    expect(decodeInteger(2n ** 64n, "decimal", "none")).toContain("at most ulong.MaxValue")
    expect(decodeInteger(-1n, "decimal", "U")).toContain("can't be negative")
    expect(decodeInteger(-(2n ** 63n) - 1n, "decimal", "none")).toContain("at least long.MinValue")
    expect(decodeInteger(-(2n ** 63n), "hexadecimal", "L")).toContain("at least long.MinValue")
  })
})

const reals = [
  Literal.real(0),
  Literal.real(-0),
  Literal.real(1.5),
  Literal.real(-2.25),
  Literal.real(1e21),
  Literal.real(5e-7),
  Literal.real(Number.MAX_VALUE),
  Literal.real(Number.MIN_VALUE),
  Literal.real(0.1, { type: "float" }),
  Literal.real(Math.fround(3.4028234663852886e38), { type: "float" })
]

const decimals = [
  Literal.decimal(BigDecimal.make(150n, 2)),
  Literal.decimal(BigDecimal.make(-5n, 0)),
  Literal.decimal(BigDecimal.make(1n, -3)),
  Literal.decimal(BigDecimal.make(7n, 4)),
  Literal.decimal(BigDecimal.make(2n ** 96n - 1n, 0))
]

describe("real and decimal literals", () => {
  it("prints doubles, floats and decimals", ({ expect }) => {
    expect(Array.map([...reals, ...decimals], print)).toEqual([
      "0.0",
      "-0.0",
      "1.5",
      "-2.25",
      "1e+21",
      "5e-7",
      "1.7976931348623157e+308",
      "5e-324",
      "0.1f",
      "3.4028234663852886e+38f",
      "1.50m",
      "-5m",
      "1000m",
      "0.0007m",
      "79228162514264337593543950335m"
    ])
  })

  it("refuses values out of range", ({ expect }) => {
    expect(
      message(
        Schema.decodeResult(Literal.RealConstant)({
          _tag: "RealConstant",
          value: { _tag: "FloatLiteral", value: 1e39 },
          type: "float"
        })
      )
    ).toContain("must fit in a float")
    expect(
      message(
        Schema.decodeResult(Literal.DecimalConstant)({ _tag: "DecimalConstant", value: BigDecimal.make(2n ** 96n, 0) })
      )
    ).toContain("must fit in a decimal")
  })
})

// Bits of a double or float as C#'s BitConverter writes them.
const doubleBits = (value: number): string => {
  const view = new DataView(new ArrayBuffer(8))
  view.setFloat64(0, value)
  return view.getBigUint64(0).toString(16).toUpperCase().padStart(16, "0")
}

const floatBits = (value: number): string => {
  const view = new DataView(new ArrayBuffer(4))
  view.setFloat32(0, value)
  return view.getUint32(0).toString(16).toUpperCase().padStart(8, "0")
}

layer(NodeServices.layer)("literals under Roslyn", (roslyn) => {
  roslyn.effect("round-trips every string in every form through the compiler", (ctx) => {
    const cases = Array.flatMap(forms, (form) => Array.map(edgeCases, (value) => Literal.string(value, { form })))
    const program = Printer.print(
      Doc.concat(
        stringArray(cases),
        Doc.hardline,
        Doc.text(
          'foreach (var value in values) System.Console.WriteLine(string.Join(" ", System.Linq.Enumerable.Select(value, c => ((int)c).ToString("X4"))));'
        )
      )
    )
    return Roslyn.expectOutput(ctx, program, lines(Array.map(cases, (literal) => codeUnits(literal.value.value))))
  })

  roslyn.effect("round-trips UTF-8 strings as their bytes", (ctx) => {
    const values = ['a"b', "é😀", "line\nbreak"]
    const statements = Array.flatMap(forms, (form) =>
      Array.map(
        values,
        (value) =>
          `System.Console.WriteLine(System.Convert.ToHexString(${print(Literal.string(value, { form, utf8: true }))}));`
      )
    )
    const expected = Array.flatMap(forms, () =>
      Array.map(values, (value) => Buffer.from(value, "utf8").toString("hex").toUpperCase())
    )
    return Roslyn.expectOutput(ctx, statements.join("\n"), lines(expected))
  })

  roslyn.effect("round-trips characters", (ctx) => {
    const chars = [
      "a",
      "'",
      '"',
      "\\",
      "\n",
      "\r",
      "\t",
      "\0",
      "\u0007",
      "\b",
      "\f",
      "\v",
      "\u001B",
      "\u007F",
      "é",
      " ",
      "﻿",
      "￿"
    ]
    const statements = Array.map(
      chars,
      (char) => `System.Console.WriteLine(((int)${print(Literal.char(char))}).ToString("X4"));`
    )
    return Roslyn.expectOutput(ctx, statements.join("\n"), lines(Array.map(chars, codeUnits)))
  })

  roslyn.effect("gives integers their values and types", (ctx) => {
    const statements = Array.map(
      integers,
      (literal) => `{ var v = ${print(literal)}; System.Console.WriteLine($"{v} {v.GetType().Name}"); }`
    )
    return Roslyn.expectOutput(
      ctx,
      statements.join("\n"),
      lines([
        "0 Int32",
        "42 Int32",
        "-7 Int32",
        "255 Int32",
        "-255 Int64",
        "5 Int32",
        "3000000000 UInt32",
        "1 Int64",
        "1 UInt32",
        "18446744073709551615 UInt64",
        "9223372036854775807 Int64",
        "-9223372036854775808 Int64",
        "-2147483648 Int32"
      ])
    )
  })

  roslyn.effect("gives reals and decimals their exact values", (ctx) => {
    const statements = [
      ...Array.map(reals, (literal) =>
        literal.type === "float"
          ? `System.Console.WriteLine(System.BitConverter.SingleToUInt32Bits(${print(literal)}).ToString("X8"));`
          : `System.Console.WriteLine(System.BitConverter.DoubleToUInt64Bits(${print(literal)}).ToString("X16"));`
      ),
      ...Array.map(
        decimals,
        (literal) =>
          `System.Console.WriteLine((${print(literal)}).ToString(System.Globalization.CultureInfo.InvariantCulture));`
      )
    ]
    const expected = [
      ...Array.map(reals, (literal) =>
        literal.type === "float" ? floatBits(literal.value.value) : doubleBits(literal.value.value)
      ),
      "1.50",
      "-5",
      "1000",
      "0.0007",
      "79228162514264337593543950335"
    ]
    return Roslyn.expectOutput(ctx, statements.join("\n"), lines(expected))
  })
})
