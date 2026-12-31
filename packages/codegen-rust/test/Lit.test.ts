import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { describeRustc, evaluateBytes } from "./support/rustc.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const print = (node: Ast.Lit) => Printer.print(RustPrinter.literal(node))

const str = (value: string, raw = false) => new Ast.LitStr({ value: new Literal.StringLiteral({ value }), raw })
const cstr = (value: string, raw = false) => new Ast.LitCStr({ value: new Literal.StringLiteral({ value }), raw })
const bstr = (value: ReadonlyArray<number>, raw = false) => new Ast.LitByteStr({ value, raw })
const char = (value: string) => new Ast.LitChar({ value: new Literal.CharLiteral({ value }) })
const int = (value: bigint, options?: Omit<ConstructorParameters<typeof Ast.LitInt>[0], "value">) =>
  new Ast.LitInt({ value: new Literal.IntegerLiteral({ value }), ...options })
const float = (value: number) => new Ast.LitFloat({ value: new Literal.FloatLiteral({ value }) })
const floatWith = (value: number, suffix: Ast.FloatSuffix) =>
  new Ast.LitFloat({ value: new Literal.FloatLiteral({ value }), suffix })

// `new` throws an opaque error; decoding the same fields shows why a value was refused.
const message = <A>(result: Result.Result<A, Schema.SchemaError>) =>
  Result.match(result, { onSuccess: () => "accepted", onFailure: (error) => error.message })

const utf8 = (text: string) => Array.fromIterable(new TextEncoder().encode(text))

// Strings that stress escaping: quotes, backslashes, line breaks, NUL and
// other controls, invisible format characters, astral code points, and text
// that looks like a raw literal's delimiter.
const tricky = [
  "",
  "plain",
  'say "hi"',
  "it's",
  "back\\slash",
  "line\nbreak\r\nwindows\rmac",
  "tab\there",
  "nul\0end",
  "\u0007\u001b[0m\u007f",
  "zero​width ‮right-to-left⁦",
  "line separator",
  "😀 café 日本",
  '"#',
  'a"##b"#',
  "\\u{41}",
  "﻿"
]

describe("Printer.literal", () => {
  it("prints each kind of literal", (ctx) => {
    ctx.expect(
      Array.map(
        [
          str("hi"),
          str('a"b\\c', true),
          cstr("hi"),
          bstr([104, 105, 0, 255]),
          new Ast.LitByte({ value: 39 }),
          char("'"),
          char("😀"),
          int(42n),
          int(255n, { base: "hex", suffix: "u8" }),
          int(8n, { base: "octal" }),
          int(5n, { base: "binary", suffix: "i32" }),
          float(1.5),
          floatWith(1, "f32"),
          floatWith(1e21, "f64"),
          float(1e-7),
          new Ast.LitBool({ value: false })
        ],
        print
      )
    ).toMatchInlineSnapshot(`
      [
        ""hi"",
        "r#"a"b\\c"#",
        "c"hi"",
        "b"hi\\0\\xFF"",
        "b'\\''",
        "'\\''",
        "'😀'",
        "42",
        "0xFFu8",
        "0o10",
        "0b101i32",
        "1.5",
        "1.0f32",
        "1e+21f64",
        "1e-7",
        "false",
      ]
    `)
  })

  it("uses as few hashes as a raw literal needs", () => {
    expect(Array.map(["a", 'a"b', 'a"#b', '"##'], (text) => print(str(text, true)))).toEqual([
      'r"a"',
      'r#"a"b"#',
      'r##"a"#b"##',
      'r###""##"###'
    ])
  })

  it("falls back to an escaped literal when a value can't be raw", () => {
    expect(print(str("a\rb", true))).toBe('"a\\rb"')
    expect(print(str("​", true))).toBe('"\\u{200B}"')
    expect(print(bstr([0xff], true))).toBe('b"\\xFF"')
    expect(print(cstr("é\r", true))).toBe('c"é\\r"')
  })

  it("prints line breaks in a raw literal as they are", () => {
    expect(print(str("a\nb", true))).toBe('r"a\nb"')
  })

  it("refuses values Rust literals can't hold", () => {
    expect(
      message(Schema.decodeResult(Ast.LitInt)({ _tag: "LitInt", value: { _tag: "IntegerLiteral", value: -1n } }))
    ).toContain("a Rust integer literal can't be negative")
    expect(
      message(Schema.decodeResult(Ast.LitFloat)({ _tag: "LitFloat", value: { _tag: "FloatLiteral", value: -0 } }))
    ).toContain("a Rust float literal can't be negative")
    expect(
      message(Schema.decodeResult(Ast.LitCStr)({ _tag: "LitCStr", value: { _tag: "StringLiteral", value: "a\0" } }))
    ).toContain("a C string literal can't contain a NUL")
    expect(message(Schema.decodeResult(Ast.LitByte)({ _tag: "LitByte", value: 256 }))).toContain("between 0 and 255")
    expect(message(Schema.decodeResult(Ast.LitByteStr)({ _tag: "LitByteStr", value: [1.5] }))).toContain("integer")
  })
})

describeRust("literal syntax", () => {
  it("prints literals rustc parses", async () => {
    const lits: ReadonlyArray<Ast.Lit> = [
      ...Array.flatMap(tricky, (text) => [
        str(text),
        str(text, true),
        cstr(text.replaceAll("\0", "")),
        cstr(text.replaceAll("\0", ""), true)
      ]),
      ...Array.flatMap(tricky, (text) => [bstr(utf8(text)), bstr(utf8(text), true)]),
      ...Array.map(
        Array.makeBy(256, (index) => index),
        (count) => new Ast.LitByte({ value: count })
      ),
      ...Array.map(["'", '"', "\\", "\n", "\0", "​", "😀", "a"], char),
      int(0n, { base: "hex", suffix: "u128" }),
      int(2n ** 128n - 1n, { suffix: "u128" }),
      floatWith(0, "f32"),
      float(Number.MAX_VALUE),
      float(Number.MIN_VALUE)
    ]
    const source = Array.map(lits, (lit) => `const _: () = { let _ = ${print(lit)}; };`).join("\n")
    expect(await parseErrors(source)).toEqual(Option.none())
  })
})

describeRustc("literal values", () => {
  it("reads back every string, C string and byte string as its value", async () => {
    const cases = Array.flatMap(tricky, (text) => {
      const nulFree = text.replaceAll("\0", "")
      return [
        { expr: `${print(str(text))}.as_bytes()`, bytes: utf8(text) },
        { expr: `${print(str(text, true))}.as_bytes()`, bytes: utf8(text) },
        { expr: `${print(cstr(nulFree))}.to_bytes()`, bytes: utf8(nulFree) },
        { expr: `${print(cstr(nulFree, true))}.to_bytes()`, bytes: utf8(nulFree) },
        { expr: print(bstr(utf8(text))), bytes: utf8(text) },
        { expr: print(bstr(utf8(text), true)), bytes: utf8(text) }
      ]
    })
    const chars = Array.map(["'", '"', "\\", "\n", "\0", "​", "😀"], (character) => ({
      expr: `${print(char(character))}.to_string().as_bytes()`,
      bytes: utf8(character)
    }))
    const bytes = Array.map(
      Array.makeBy(256, (index) => index),
      (count) => ({
        expr: `&[${print(new Ast.LitByte({ value: count }))}]`,
        bytes: [count]
      })
    )
    const all = [...cases, ...chars, ...bytes]
    expect(
      Array.map(await evaluateBytes(Array.map(all, (current) => current.expr)), (evaluateByte) =>
        Array.fromIterable(evaluateByte)
      )
    ).toEqual(Array.map(all, (current) => current.bytes))
  })
})
