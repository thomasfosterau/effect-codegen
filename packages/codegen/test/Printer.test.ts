import { describe, expect, it } from "@effect/vitest"
import { Doc, Printer } from "@thomasfosterau/effect-codegen"
import * as Array from "effect/Array"
import { pipe } from "effect/Function"

const text = Doc.text
const comma = Doc.concat(text(","), Doc.line)

// `f(a, b, …)`, breaking one argument per line with a trailing comma.
const call = (name: string, ...args: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(
    text(name),
    Doc.group(
      Doc.concat(
        text("("),
        Doc.indent(Doc.concat(Doc.softline, Doc.join(args, comma), Doc.ifBreak(text(",")))),
        Doc.softline,
        text(")")
      )
    )
  )

const words = (...ws: ReadonlyArray<string>) => Array.map(ws, text)

const block = (...statements: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(
    text("{"),
    Doc.indent(Doc.concat(Doc.hardline, Doc.join(statements, Doc.hardline))),
    Doc.hardline,
    text("}")
  )

interface Case {
  readonly name: string
  readonly doc: Doc.Doc
  readonly options?: Printer.Options
  readonly expected: string
}

const table = (cases: ReadonlyArray<Case>) =>
  it.each(cases)("$name", ({ doc, expected, options }) => {
    expect(Printer.print(doc, options)).toBe(expected)
  })

describe("Printer", () => {
  describe("grouping", () => {
    table([
      { name: "prints a group flat when it fits", doc: call("f", ...words("a", "b")), expected: "f(a, b)" },
      {
        name: "breaks a group that doesn't fit",
        doc: call("f", ...words("alpha", "beta")),
        options: { width: 10 },
        expected: "f(\n  alpha,\n  beta,\n)"
      },
      {
        name: "fits a group exactly at the width",
        doc: call("f", ...words("ab", "cd")),
        options: { width: 10 },
        expected: "f(ab, cd)"
      },
      {
        name: "counts the text after a group towards whether it fits",
        doc: Doc.concat(call("f", ...words("ab", "cd")), text(";;")),
        options: { width: 10 },
        expected: "f(\n  ab,\n  cd,\n);;"
      },
      {
        name: "stops measuring at a line that the enclosing layout breaks",
        doc: Doc.concat(call("f", ...words("ab", "cd")), Doc.hardline, text("a very long line")),
        options: { width: 10 },
        expected: "f(ab, cd)\na very long line"
      },
      {
        name: "breaks the outer group before an inner one",
        doc: call("outer", call("inner", ...words("a", "b")), text("c")),
        options: { width: 16 },
        expected: "outer(\n  inner(a, b),\n  c,\n)"
      },
      {
        name: "breaks inner groups that still don't fit",
        doc: call("outer", call("inner", ...words("alpha", "beta"))),
        options: { width: 12 },
        expected: "outer(\n  inner(\n    alpha,\n    beta,\n  ),\n)"
      },
      {
        name: "breaks a group with shouldBreak, and its parents",
        doc: call(
          "f",
          Doc.group(Doc.concat(text("["), Doc.indent(Doc.concat(Doc.softline, text("x"))), Doc.softline, text("]")), {
            shouldBreak: true
          })
        ),
        expected: "f(\n  [\n    x\n  ],\n)"
      },
      {
        name: "breaks every group enclosing a hard line",
        doc: call("f", call("g", block(text("x")))),
        expected: "f(\n  g(\n    {\n      x\n    },\n  ),\n)"
      },
      {
        name: "breaks every group enclosing a break parent, printing nothing",
        doc: call("f", Doc.concat(text("a"), Doc.breakParent), text("b")),
        expected: "f(\n  a,\n  b,\n)"
      },
      {
        name: "prints lines outside any group broken",
        doc: Doc.concat(text("a"), Doc.line, text("b"), Doc.softline, text("c")),
        expected: "a\nb\nc"
      },
      {
        name: "prints a soft line as nothing and a line as a space when flat",
        doc: Doc.group(Doc.concat(text("a"), Doc.line, text("b"), Doc.softline, text("c"))),
        expected: "a bc"
      },
      { name: "prints empty as nothing", doc: Doc.empty, expected: "" }
    ])
  })

  describe("nesting and alignment", () => {
    table([
      {
        name: "nests by a fixed number of columns",
        doc: Doc.concat(
          text("a"),
          Doc.nest(Doc.concat(Doc.hardline, text("b"), Doc.nest(Doc.concat(Doc.hardline, text("c")), 3)), 1)
        ),
        expected: "a\n b\n    c"
      },
      {
        name: "dedents with a negative nest",
        doc: Doc.indent(
          Doc.indent(Doc.concat(Doc.hardline, text("a"), Doc.nest(Doc.concat(Doc.hardline, text("b")), -2)))
        ),
        expected: "\n    a\n  b"
      },
      {
        name: "stops dedenting at column zero",
        doc: Doc.concat(text("a"), Doc.nest(Doc.concat(Doc.hardline, text("b")), -4)),
        expected: "a\nb"
      },
      {
        name: "aligns to the column where the document starts",
        doc: Doc.concat(text("let x = "), Doc.align(Doc.concat(text("a"), Doc.hardline, text("b")))),
        expected: "let x = a\n        b"
      },
      {
        name: "aligns relative to the enclosing indentation",
        doc: Doc.indent(
          Doc.concat(
            Doc.hardline,
            text("f("),
            Doc.align(Doc.join(words("a", "b"), Doc.concat(text(","), Doc.hardline))),
            text(")")
          )
        ),
        expected: "\n  f(a,\n    b)"
      },
      {
        name: "indents inside an alignment",
        doc: Doc.concat(text("xy"), Doc.align(Doc.indent(Doc.concat(Doc.hardline, text("a"))))),
        expected: "xy\n    a"
      }
    ])
  })

  describe("if-break", () => {
    const list = Doc.groupId("list")
    const items = Doc.group(
      Doc.concat(
        text("["),
        Doc.indent(Doc.concat(Doc.softline, Doc.join(words("aa", "bb"), comma))),
        Doc.softline,
        text("]")
      ),
      { id: list }
    )
    table([
      {
        name: "chooses the flat document in a flat group",
        doc: Doc.group(Doc.concat(text("a"), Doc.ifBreak(text("broken"), text("flat")))),
        expected: "aflat"
      },
      {
        name: "chooses the broken document in a broken group",
        doc: Doc.group(Doc.concat(text("a"), Doc.ifBreak(text("broken"), text("flat")), Doc.hardline)),
        expected: "abroken\n"
      },
      {
        name: "follows a named group that broke",
        doc: Doc.concat(items, Doc.ifBreak(text(" // broken"), text(" // flat"), { groupId: list })),
        options: { width: 6 },
        expected: "[\n  aa,\n  bb\n] // broken"
      },
      {
        name: "follows a named group that stayed flat",
        doc: Doc.concat(items, Doc.ifBreak(text(" // broken"), text(" // flat"), { groupId: list })),
        expected: "[aa, bb] // flat"
      },
      {
        name: "treats a named group that hasn't printed yet as flat",
        doc: Doc.concat(Doc.ifBreak(text("broken "), text("flat "), { groupId: Doc.groupId("later") }), text("x")),
        expected: "flat x"
      },
      {
        name: "measures the branch the group will take",
        doc: Doc.group(Doc.concat(text("abc"), Doc.ifBreak(text(""), text("-very-long-flat-text")))),
        options: { width: 10 },
        expected: "abc"
      }
    ])
  })

  describe("line suffix", () => {
    table([
      {
        name: "defers content to the end of the line",
        doc: Doc.concat(text("a"), Doc.lineSuffix(text(" // note")), text(";"), Doc.hardline, text("b")),
        expected: "a; // note\nb"
      },
      {
        name: "flushes suffixes in order at the end of the document",
        doc: Doc.concat(text("a"), Doc.lineSuffix(text(" // 1")), Doc.lineSuffix(text(" // 2")), text(";")),
        expected: "a; // 1 // 2"
      },
      {
        name: "flushes before a broken line, keeping the line's indentation",
        doc: Doc.indent(
          Doc.concat(
            text("{"),
            Doc.hardline,
            text("a"),
            Doc.lineSuffix(text(" // a")),
            text(","),
            Doc.hardline,
            text("b")
          )
        ),
        expected: "{\n  a, // a\n  b"
      },
      {
        name: "is not measured when fitting a group",
        doc: Doc.group(
          Doc.concat(text("f(a,"), Doc.lineSuffix(text(" // a long trailing comment")), Doc.line, text("b)"))
        ),
        options: { width: 10 },
        expected: "f(a, b) // a long trailing comment"
      }
    ])
  })

  describe("options", () => {
    const nested = block(text("a"), block(text("b")))
    table([
      { name: "indents with two spaces by default", doc: nested, expected: "{\n  a\n  {\n    b\n  }\n}" },
      {
        name: "indents with indentWidth spaces",
        doc: nested,
        options: { indentWidth: 4 },
        expected: "{\n    a\n    {\n        b\n    }\n}"
      },
      { name: "indents with tabs", doc: nested, options: { useTabs: true }, expected: "{\n\ta\n\t{\n\t\tb\n\t}\n}" },
      {
        name: "keeps trailing alignment as spaces with tabs",
        doc: Doc.indent(
          Doc.concat(Doc.hardline, text("x = "), Doc.align(Doc.concat(text("a"), Doc.hardline, text("b"))))
        ),
        options: { useTabs: true },
        expected: "\n\tx = a\n\t    b"
      },
      {
        name: "turns alignment before an indent into a tab",
        doc: Doc.nest(Doc.indent(Doc.concat(Doc.hardline, text("a"))), 1),
        options: { useTabs: true },
        expected: "\n\t\ta"
      },
      {
        name: "measures tabs at tabWidth",
        doc: Doc.indent(Doc.concat(Doc.hardline, call("f", ...words("ab", "cd")))),
        options: { useTabs: true, tabWidth: 4, width: 12 },
        expected: "\n\tf(\n\t\tab,\n\t\tcd,\n\t)"
      },
      {
        name: "measures tabs at indentWidth by default",
        doc: Doc.indent(Doc.concat(Doc.hardline, call("f", ...words("ab", "cd")))),
        options: { useTabs: true, width: 12 },
        expected: "\n\tf(ab, cd)"
      },
      {
        name: "prints \\r\\n line endings",
        doc: nested,
        options: { lineEnding: "\r\n" },
        expected: "{\r\n  a\r\n  {\r\n    b\r\n  }\r\n}"
      },
      {
        name: "trims trailing whitespace by default",
        doc: Doc.concat(text("a  "), Doc.indent(Doc.concat(Doc.hardline, Doc.hardline, text("b"))), text(" \t")),
        expected: "a\n\n  b"
      },
      {
        name: "keeps trailing whitespace when asked",
        doc: Doc.concat(text("a  "), Doc.indent(Doc.concat(Doc.hardline, Doc.hardline, text("b"))), text(" \t")),
        options: { trimTrailingWhitespace: false },
        expected: "a  \n  \n  b \t"
      },
      { name: "adds a final newline", doc: text("a"), options: { finalNewline: true }, expected: "a\n" },
      {
        name: "doesn't double a final newline",
        doc: Doc.concat(text("a"), Doc.hardline),
        options: { finalNewline: true },
        expected: "a\n"
      },
      {
        name: "uses the line ending for the final newline",
        doc: text("a"),
        options: { finalNewline: true, lineEnding: "\r\n" },
        expected: "a\r\n"
      },
      { name: "leaves empty output empty", doc: Doc.empty, options: { finalNewline: true }, expected: "" },
      {
        name: "never breaks a group with an infinite width",
        doc: call("f", ...Array.makeBy(50, (index) => text(`argument${index}`))),
        options: { width: Number.POSITIVE_INFINITY },
        expected: `f(${Array.makeBy(50, (index) => `argument${index}`).join(", ")})`
      }
    ])
  })

  describe("text", () => {
    table([
      {
        name: "measures text in code points",
        doc: Doc.group(Doc.concat(text("😀😀😀"), Doc.line, text("ab"))),
        options: { width: 6 },
        expected: "😀😀😀 ab"
      },
      {
        name: "prints line breaks in text literally, breaking enclosing groups",
        doc: Doc.indent(Doc.group(Doc.concat(text("x"), Doc.line, text("`a  \nb`"), Doc.line, text("y")))),
        expected: "x\n  `a  \nb`\n  y"
      },
      {
        name: "measures from the last line of multi-line text",
        doc: Doc.concat(text("`a\nbcdefgh`"), Doc.group(Doc.concat(Doc.line, text("ok")))),
        options: { width: 10 },
        expected: "`a\nbcdefgh`\nok"
      }
    ])
  })

  it("supports pipeable and data-first calls", () => {
    const doc = call("f", ...words("alpha", "beta"))
    expect(pipe(doc, Printer.print({ width: 10 }))).toBe(Printer.print(doc, { width: 10 }))
    expect(doc.pipe(Printer.print())).toBe(Printer.print(doc))
  })

  it("prints shared subdocuments in each place they occur", () => {
    const shared = call("g", ...words("a", "b"))
    expect(Printer.print(Doc.concat(shared, Doc.hardline, Doc.indent(Doc.concat(Doc.hardline, shared))))).toBe(
      "g(a, b)\n\n  g(a, b)"
    )
  })

  describe("stack safety", () => {
    const size = 100_000

    it("prints a 100k-element list", () => {
      const doc = call("f", ...Array.makeBy(size, (index) => text(`x${index}`)))
      const output = Printer.print(doc)
      expect(output.split("\n")).toHaveLength(size + 2)
      expect(output.endsWith("  x99999,\n)")).toBe(true)
    })

    it("prints groups nested 100k deep", () => {
      const doc = Array.reduce(Array.range(1, size), text("x"), (inner) =>
        Doc.group(Doc.concat(text("("), inner, Doc.softline, text(")")))
      )
      const output = Printer.print(doc, { width: Number.POSITIVE_INFINITY })
      expect(output).toBe("(".repeat(size) + "x" + ")".repeat(size))
    })

    it("breaks groups nested 100k deep", () => {
      const doc = Array.reduce(Array.range(1, size), text("x"), (inner) =>
        Doc.group(Doc.concat(text("["), inner, Doc.softline, text("]")))
      )
      const output = Printer.print(doc)
      expect(output.split("\n")).toHaveLength(size + 1)
    })

    it("prints concatenations and alignments nested 100k deep", () => {
      const doc = Array.reduce(Array.range(1, size), text("x"), (inner) =>
        Doc.concat(text("a"), Doc.align(Doc.concat(inner, Doc.lineSuffix(text("")))))
      )
      expect(Printer.print(doc)).toBe("a".repeat(size) + "x")
    })
  })
})
