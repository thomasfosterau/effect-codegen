import { describe, expect, it } from "@effect/vitest"
import { Doc, Printer } from "@thomasfosterau/effect-codegen"
import * as Arr from "effect/Array"
import { pipe } from "effect/Function"

const t = Doc.text
const comma = Doc.concat(t(","), Doc.line)

// `f(a, b, …)`, breaking one argument per line with a trailing comma.
const call = (name: string, ...args: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(
    t(name),
    Doc.group(
      Doc.concat(
        t("("),
        Doc.indent(Doc.concat(Doc.softline, Doc.join(args, comma), Doc.ifBreak(t(",")))),
        Doc.softline,
        t(")")
      )
    )
  )

const words = (...ws: ReadonlyArray<string>) => Arr.map(ws, t)

const block = (...statements: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(t("{"), Doc.indent(Doc.concat(Doc.hardline, Doc.join(statements, Doc.hardline))), Doc.hardline, t("}"))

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
        doc: Doc.concat(call("f", ...words("ab", "cd")), t(";;")),
        options: { width: 10 },
        expected: "f(\n  ab,\n  cd,\n);;"
      },
      {
        name: "stops measuring at a line that the enclosing layout breaks",
        doc: Doc.concat(call("f", ...words("ab", "cd")), Doc.hardline, t("a very long line")),
        options: { width: 10 },
        expected: "f(ab, cd)\na very long line"
      },
      {
        name: "breaks the outer group before an inner one",
        doc: call("outer", call("inner", ...words("a", "b")), t("c")),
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
          Doc.group(Doc.concat(t("["), Doc.indent(Doc.concat(Doc.softline, t("x"))), Doc.softline, t("]")), {
            shouldBreak: true
          })
        ),
        expected: "f(\n  [\n    x\n  ],\n)"
      },
      {
        name: "breaks every group enclosing a hard line",
        doc: call("f", call("g", block(t("x")))),
        expected: "f(\n  g(\n    {\n      x\n    },\n  ),\n)"
      },
      {
        name: "breaks every group enclosing a break parent, printing nothing",
        doc: call("f", Doc.concat(t("a"), Doc.breakParent), t("b")),
        expected: "f(\n  a,\n  b,\n)"
      },
      {
        name: "prints lines outside any group broken",
        doc: Doc.concat(t("a"), Doc.line, t("b"), Doc.softline, t("c")),
        expected: "a\nb\nc"
      },
      {
        name: "prints a soft line as nothing and a line as a space when flat",
        doc: Doc.group(Doc.concat(t("a"), Doc.line, t("b"), Doc.softline, t("c"))),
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
          t("a"),
          Doc.nest(Doc.concat(Doc.hardline, t("b"), Doc.nest(Doc.concat(Doc.hardline, t("c")), 3)), 1)
        ),
        expected: "a\n b\n    c"
      },
      {
        name: "dedents with a negative nest",
        doc: Doc.indent(Doc.indent(Doc.concat(Doc.hardline, t("a"), Doc.nest(Doc.concat(Doc.hardline, t("b")), -2)))),
        expected: "\n    a\n  b"
      },
      {
        name: "stops dedenting at column zero",
        doc: Doc.concat(t("a"), Doc.nest(Doc.concat(Doc.hardline, t("b")), -4)),
        expected: "a\nb"
      },
      {
        name: "aligns to the column where the document starts",
        doc: Doc.concat(t("let x = "), Doc.align(Doc.concat(t("a"), Doc.hardline, t("b")))),
        expected: "let x = a\n        b"
      },
      {
        name: "aligns relative to the enclosing indentation",
        doc: Doc.indent(
          Doc.concat(
            Doc.hardline,
            t("f("),
            Doc.align(Doc.join(words("a", "b"), Doc.concat(t(","), Doc.hardline))),
            t(")")
          )
        ),
        expected: "\n  f(a,\n    b)"
      },
      {
        name: "indents inside an alignment",
        doc: Doc.concat(t("xy"), Doc.align(Doc.indent(Doc.concat(Doc.hardline, t("a"))))),
        expected: "xy\n    a"
      }
    ])
  })

  describe("if-break", () => {
    const list = Doc.groupId("list")
    const items = Doc.group(
      Doc.concat(
        t("["),
        Doc.indent(Doc.concat(Doc.softline, Doc.join(words("aa", "bb"), comma))),
        Doc.softline,
        t("]")
      ),
      { id: list }
    )
    table([
      {
        name: "chooses the flat document in a flat group",
        doc: Doc.group(Doc.concat(t("a"), Doc.ifBreak(t("broken"), t("flat")))),
        expected: "aflat"
      },
      {
        name: "chooses the broken document in a broken group",
        doc: Doc.group(Doc.concat(t("a"), Doc.ifBreak(t("broken"), t("flat")), Doc.hardline)),
        expected: "abroken\n"
      },
      {
        name: "follows a named group that broke",
        doc: Doc.concat(items, Doc.ifBreak(t(" // broken"), t(" // flat"), { groupId: list })),
        options: { width: 6 },
        expected: "[\n  aa,\n  bb\n] // broken"
      },
      {
        name: "follows a named group that stayed flat",
        doc: Doc.concat(items, Doc.ifBreak(t(" // broken"), t(" // flat"), { groupId: list })),
        expected: "[aa, bb] // flat"
      },
      {
        name: "treats a named group that hasn't printed yet as flat",
        doc: Doc.concat(Doc.ifBreak(t("broken "), t("flat "), { groupId: Doc.groupId("later") }), t("x")),
        expected: "flat x"
      },
      {
        name: "measures the branch the group will take",
        doc: Doc.group(Doc.concat(t("abc"), Doc.ifBreak(t(""), t("-very-long-flat-text")))),
        options: { width: 10 },
        expected: "abc"
      }
    ])
  })

  describe("line suffix", () => {
    table([
      {
        name: "defers content to the end of the line",
        doc: Doc.concat(t("a"), Doc.lineSuffix(t(" // note")), t(";"), Doc.hardline, t("b")),
        expected: "a; // note\nb"
      },
      {
        name: "flushes suffixes in order at the end of the document",
        doc: Doc.concat(t("a"), Doc.lineSuffix(t(" // 1")), Doc.lineSuffix(t(" // 2")), t(";")),
        expected: "a; // 1 // 2"
      },
      {
        name: "flushes before a broken line, keeping the line's indentation",
        doc: Doc.indent(
          Doc.concat(t("{"), Doc.hardline, t("a"), Doc.lineSuffix(t(" // a")), t(","), Doc.hardline, t("b"))
        ),
        expected: "{\n  a, // a\n  b"
      },
      {
        name: "is not measured when fitting a group",
        doc: Doc.group(Doc.concat(t("f(a,"), Doc.lineSuffix(t(" // a long trailing comment")), Doc.line, t("b)"))),
        options: { width: 10 },
        expected: "f(a, b) // a long trailing comment"
      }
    ])
  })

  describe("options", () => {
    const nested = block(t("a"), block(t("b")))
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
        doc: Doc.indent(Doc.concat(Doc.hardline, t("x = "), Doc.align(Doc.concat(t("a"), Doc.hardline, t("b"))))),
        options: { useTabs: true },
        expected: "\n\tx = a\n\t    b"
      },
      {
        name: "turns alignment before an indent into a tab",
        doc: Doc.nest(Doc.indent(Doc.concat(Doc.hardline, t("a"))), 1),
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
        doc: Doc.concat(t("a  "), Doc.indent(Doc.concat(Doc.hardline, Doc.hardline, t("b"))), t(" \t")),
        expected: "a\n\n  b"
      },
      {
        name: "keeps trailing whitespace when asked",
        doc: Doc.concat(t("a  "), Doc.indent(Doc.concat(Doc.hardline, Doc.hardline, t("b"))), t(" \t")),
        options: { trimTrailingWhitespace: false },
        expected: "a  \n  \n  b \t"
      },
      { name: "adds a final newline", doc: t("a"), options: { finalNewline: true }, expected: "a\n" },
      {
        name: "doesn't double a final newline",
        doc: Doc.concat(t("a"), Doc.hardline),
        options: { finalNewline: true },
        expected: "a\n"
      },
      {
        name: "uses the line ending for the final newline",
        doc: t("a"),
        options: { finalNewline: true, lineEnding: "\r\n" },
        expected: "a\r\n"
      },
      { name: "leaves empty output empty", doc: Doc.empty, options: { finalNewline: true }, expected: "" },
      {
        name: "never breaks a group with an infinite width",
        doc: call("f", ...Arr.makeBy(50, (i) => t(`argument${i}`))),
        options: { width: Number.POSITIVE_INFINITY },
        expected: `f(${Arr.makeBy(50, (i) => `argument${i}`).join(", ")})`
      }
    ])
  })

  describe("text", () => {
    table([
      {
        name: "measures text in code points",
        doc: Doc.group(Doc.concat(t("😀😀😀"), Doc.line, t("ab"))),
        options: { width: 6 },
        expected: "😀😀😀 ab"
      },
      {
        name: "prints line breaks in text literally, breaking enclosing groups",
        doc: Doc.indent(Doc.group(Doc.concat(t("x"), Doc.line, t("`a  \nb`"), Doc.line, t("y")))),
        expected: "x\n  `a  \nb`\n  y"
      },
      {
        name: "measures from the last line of multi-line text",
        doc: Doc.concat(t("`a\nbcdefgh`"), Doc.group(Doc.concat(Doc.line, t("ok")))),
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
      const doc = call("f", ...Arr.makeBy(size, (i) => t(`x${i}`)))
      const output = Printer.print(doc)
      expect(output.split("\n")).toHaveLength(size + 2)
      expect(output.endsWith("  x99999,\n)")).toBe(true)
    })

    it("prints groups nested 100k deep", () => {
      const doc = Arr.reduce(Arr.range(1, size), t("x"), (inner) =>
        Doc.group(Doc.concat(t("("), inner, Doc.softline, t(")")))
      )
      const output = Printer.print(doc, { width: Number.POSITIVE_INFINITY })
      expect(output).toBe("(".repeat(size) + "x" + ")".repeat(size))
    })

    it("breaks groups nested 100k deep", () => {
      const doc = Arr.reduce(Arr.range(1, size), t("x"), (inner) =>
        Doc.group(Doc.concat(t("["), inner, Doc.softline, t("]")))
      )
      const output = Printer.print(doc)
      expect(output.split("\n")).toHaveLength(size + 1)
    })

    it("prints concatenations and alignments nested 100k deep", () => {
      const doc = Arr.reduce(Arr.range(1, size), t("x"), (inner) =>
        Doc.concat(t("a"), Doc.align(Doc.concat(inner, Doc.lineSuffix(t("")))))
      )
      expect(Printer.print(doc)).toBe("a".repeat(size) + "x")
    })
  })
})
