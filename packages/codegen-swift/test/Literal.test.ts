import { describe, it, assert, expect, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-swift/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-swift/Printer"
import * as Array from "effect/Array"
import * as Result from "effect/Result"
import { expectOutput, expectParses } from "./utils/swiftc.ts"

const print = (expr: Ast.Expr): string => CorePrinter.print(Printer.expr(expr))
const id = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (made) => made, onFailure: (error) => assert.fail(error.message) })

// A program binding each expression, so the parser sees it in expression position.
const bindings = (exprs: ReadonlyArray<Ast.Expr>): string =>
  CorePrinter.print(
    Doc.join(
      Array.map(exprs, (expr, index) => Doc.concat(Doc.text(`let v${index} = `), Printer.expr(expr))),
      Doc.hardline
    )
  )

// Strings whose escaping is easy to get wrong.
const tricky: ReadonlyArray<string> = [
  "",
  "plain",
  'say "hi"',
  'three """ quotes and """""" six',
  '"',
  '""',
  'ends with """',
  "back\\slash and \\(not interpolation)",
  "trailing backslash \\",
  "line one\nline two\n",
  "\n\nblank lines\n\n",
  "trailing space \nand tab\t\nend ",
  "carriage\r\nreturn",
  "nul \0 bell \u0007 escape \u001B delete \u007F",
  "unicode: café, 日本語, 😀, 👩‍👩‍👧",
  "invisible: \u200B \u2028 \u2029 \uFEFF \u00AD",
  'raw-looking "# and \\# and "## and \\##',
  "    indented\n\tindented with a tab"
]

const forms: ReadonlyArray<{ readonly multiline?: boolean; readonly raw?: boolean }> = [
  {},
  { multiline: true },
  { raw: true },
  { multiline: true, raw: true }
]

const indented = CorePrinter.print(
  Doc.concat(
    Doc.text("func f() {"),
    Doc.indent(
      Doc.concat(Doc.hardline, Doc.text("let s = "), Printer.expr(Ast.string(["a\n\n  b"], { multiline: true })))
    ),
    Doc.hardline,
    Doc.text("}")
  )
)

describe("Swift literals", () => {
  it("prints numbers, booleans and nil", () => {
    expect(
      Array.map(
        [
          Ast.integer(0n),
          Ast.integer(42n),
          Ast.integer(-7n),
          Ast.integer(2n ** 70n),
          Ast.integer(255n, "hexadecimal"),
          Ast.integer(-255n, "hexadecimal"),
          Ast.integer(10n, "binary"),
          Ast.integer(8n, "octal"),
          Ast.float(1.5),
          Ast.float(3),
          Ast.float(-0),
          Ast.float(1e21),
          Ast.float(5e-7),
          Ast.boolean(true),
          Ast.boolean(false),
          Ast.nil,
          Ast.reference(id("count")),
          Ast.reference(id("default"))
        ],
        print
      )
    ).toMatchInlineSnapshot(`
      [
        "0",
        "42",
        "-7",
        "1180591620717411303424",
        "0xFF",
        "-0xFF",
        "0b1010",
        "0o10",
        "1.5",
        "3.0",
        "-0.0",
        "1e+21",
        "5e-7",
        "true",
        "false",
        "nil",
        "count",
        "\`default\`",
      ]
    `)
  })

  it("escapes single-line strings", () => {
    expect(print(Ast.string(['say "hi"\\\n\t\0\u0007😀\u2028']))).toBe('"say \\"hi\\"\\\\\\n\\t\\0\\u{7}😀\\u{2028}"')
  })

  it("escapes only the third quote in a row in multi-line strings", () => {
    expect(print(Ast.string(['a """ b """""" c\nd ""'], { multiline: true }))).toMatchInlineSnapshot(`
      """"
      a ""\\" b ""\\"""\\" c
      d ""
      """"
    `)
  })

  it("keeps trailing spaces in multi-line strings, which printing would trim", () => {
    expect(print(Ast.string(["one \ntwo  \n "], { multiline: true }))).toMatchInlineSnapshot(`
      """"
      one\\u{20}
      two \\u{20}
      \\u{20}
      """"
    `)
  })

  it("uses as few raw delimiters as the content allows", () => {
    expect(
      Array.map(["plain", 'a "quote"', 'a "# b', "a \\## b", "\\(x)\n"], (text) =>
        print(Ast.string([text], { raw: true }))
      )
    ).toMatchInlineSnapshot(`
      [
        "#"plain"#",
        "#"a "quote""#",
        "##"a "# b"##",
        "###"a \\## b"###",
        "#"\\(x)\\#n"#",
      ]
    `)
  })

  it("interpolates expressions, with labels", () => {
    const price = Ast.reference(id("price"))
    const labeled = new Ast.ExpressionSegment({
      expressions: [
        new Ast.LabeledExpr({ expression: price }),
        new Ast.LabeledExpr({ label: id("format"), expression: Ast.string(["%.2f"]) })
      ]
    })
    expect(
      Array.map(
        [
          Ast.string(["Total: ", price, "!"]),
          Ast.string(['"', labeled, '"']),
          Ast.string(["\\", price], { raw: true }),
          Ast.string(["Nested ", Ast.string(["inner ", price])]),
          Ast.string(["a\n", price, " b"], { multiline: true })
        ],
        print
      )
    ).toMatchInlineSnapshot(`
      [
        ""Total: \\(price)!"",
        ""\\"\\(price, format: "%.2f")\\""",
        "#"\\\\#(price)"#",
        ""Nested \\("inner \\(price)")"",
        """"
      a
      \\(price) b
      """",
      ]
    `)
  })

  it("prints a single-line string as multi-line when an interpolation can't be one line", () => {
    const inner = Ast.string(["x\ny"], { multiline: true })
    expect(print(Ast.string(["outer ", inner]))).toMatchInlineSnapshot(`
      """"
      outer \\("""
      x
      y
      """)
      """"
    `)
  })

  it("indents multi-line strings with the code around them", () => {
    expect(indented).toMatchInlineSnapshot(`
      "func f() {
        let s = """
        a

          b
        """
      }"
    `)
  })
})

layer(NodeServices.layer)("Swift literals under swiftc", (swiftc) => {
  swiftc.effect("parses every number form", () =>
    expectParses(
      bindings([
        Ast.integer(-7n),
        Ast.integer(-255n, "hexadecimal"),
        Ast.integer(10n, "binary"),
        Ast.integer(8n, "octal"),
        Ast.float(-0),
        Ast.float(1e21),
        Ast.float(5e-7),
        Ast.float(1.7976931348623157e308),
        Ast.reference(id("default"))
      ])
    )
  )

  swiftc.effect("parses a string nested in an interpolation", () =>
    expectParses(
      bindings([
        Ast.string(["outer ", Ast.string(["x\ny"], { multiline: true })]),
        Ast.string(["outer ", Ast.string(["inner ", Ast.string(["innermost"])])], { raw: true })
      ])
    )
  )

  swiftc.effect("parses an indented multi-line string", () => expectParses(indented))

  swiftc.effect("parses every string in every form", () => {
    const price = Ast.reference(id("price"))
    const strings = Array.flatMap(forms, (form) => [
      ...Array.map(tricky, (text) => Ast.string([text], form)),
      Ast.string([...tricky.slice(0, 4), price, ...tricky.slice(4)], form)
    ])
    return expectParses(`let price = 1\n${bindings(strings)}`)
  })

  swiftc.effect("round-trips every string in every form through the compiler", () => {
    const cases = Array.flatMap(forms, (form) => Array.map(tricky, (text) => [text, Ast.string([text], form)] as const))
    const program = CorePrinter.print(
      Doc.concat(
        Doc.text("let values: [String] = ["),
        Doc.indent(
          Doc.concat(
            Doc.hardline,
            Doc.join(
              Array.map(cases, ([, expr]) => Printer.expr(expr)),
              Doc.concat(Doc.text(","), Doc.hardline)
            )
          )
        ),
        Doc.hardline,
        Doc.text("]"),
        Doc.hardline,
        Doc.text(
          'for value in values { print(value.unicodeScalars.map { String($0.value, radix: 16) }.joined(separator: " ")) }'
        )
      )
    )
    const expected = Array.map(cases, ([text]) =>
      Array.map(Array.fromIterable(text), (char) => (char.codePointAt(0) ?? 0).toString(16)).join(" ")
    )
    return expectOutput(program, Array.map(expected, (line) => `${line}\n`).join(""))
  })
})
