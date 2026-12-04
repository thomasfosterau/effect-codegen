import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Arr from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import type * as Ast from "../Ast.ts"
import { flatten } from "./flat.ts"

// A string literal's contents as text runs and printed interpolations, with
// adjacent text merged so escaping sees whole runs of quotes and spaces.
type Part = { readonly _tag: "Text"; readonly text: string } | { readonly _tag: "Interpolation"; readonly doc: Doc.Doc }

const textPart = (text: string): Part => ({ _tag: "Text", text })

const parts = (
  segments: ReadonlyArray<Ast.StringLiteralSegment>,
  interpolation: (segment: Ast.ExpressionSegment) => Doc.Doc
): ReadonlyArray<Part> =>
  Arr.reduce(segments, Arr.empty<Part>(), (acc, segment) => {
    if (P.isTagged(segment, "ExpressionSegment")) {
      return Arr.append(acc, { _tag: "Interpolation", doc: interpolation(segment) })
    }
    const last = Arr.last(acc)
    return Option.isSome(last) && P.isTagged(last.value, "Text")
      ? Arr.append(Arr.dropRight(acc, 1), textPart(last.value.text + segment.content.value))
      : Arr.append(acc, textPart(segment.content.value))
  })

// The fewest `#`s (at least one) such that no `"` or `\` in the text is
// followed by that many, so neither closes the literal nor starts an escape.
const poundsFor = (texts: ReadonlyArray<string>): string => {
  const longest = Arr.reduce(texts, 0, (max, text) =>
    Arr.reduce(Arr.fromIterable(text.matchAll(/["\\](#*)/g)), max, (m, match) => Math.max(m, (match[1] ?? "").length))
  )
  return "#".repeat(longest + 1)
}

const shortEscapes = HashMap.make(["\r", "r"], ["\t", "t"], ["\0", "0"])

interface Form {
  readonly multiline: boolean
  readonly pounds: string
}

// Escapes one line of text (no `\n` in it). `endsLine` says whether the line
// ends here, where a trailing space must be escaped so trimming keeps it.
const escapeLine = (form: Form, text: string, endsLine: boolean): string => {
  const intro = `\\${form.pounds}`
  const raw = form.pounds !== ""
  const chars = Arr.fromIterable(text)
  // `quotes` counts the unescaped `"`s just written, for multi-line literals,
  // where only a third in a row needs escaping.
  const [, escaped] = Arr.mapAccum(chars, 0, (quotes, char, i): readonly [number, string] => {
    const short = HashMap.get(shortEscapes, char)
    if (Option.isSome(short)) {
      return [0, intro + short.value]
    }
    if (char === "\n") {
      return [0, `${intro}n`]
    }
    if (!raw && char === "\\") {
      return [0, "\\\\"]
    }
    if (!raw && char === '"') {
      return !form.multiline || quotes === 2 ? [0, '\\"'] : [quotes + 1, '"']
    }
    if (form.multiline && endsLine && char === " " && i === chars.length - 1) {
      return [0, `${intro}u{20}`]
    }
    return [0, Literal.isPrintable(char) ? char : `${intro}u{${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()}}`]
  })
  return escaped.join("")
}

const interpolationDoc = (form: Form, doc: Doc.Doc): Doc.Doc =>
  Doc.concat(Doc.text(`\\${form.pounds}(`), doc, Doc.text(")"))

const singleLine = (form: Form, contents: ReadonlyArray<Part>): Doc.Doc =>
  Doc.concat(
    Doc.text(`${form.pounds}"`),
    ...Arr.map(contents, (part) =>
      P.isTagged(part, "Text") ? Doc.text(escapeLine(form, part.text, false)) : interpolationDoc(form, part.doc)
    ),
    Doc.text(`"${form.pounds}`)
  )

// Splits the parts into lines at each `\n` in their text.
const lines = (contents: ReadonlyArray<Part>): ReadonlyArray<ReadonlyArray<Part>> =>
  Arr.reduce(contents, Arr.of(Arr.empty<Part>()), (acc, part) => {
    if (P.isTagged(part, "Interpolation")) {
      return Arr.modifyLastNonEmpty(acc, (line) => Arr.append(line, part))
    }
    const [first, ...rest] = part.text.split("\n")
    const withFirst = Arr.modifyLastNonEmpty(acc, (line) =>
      first === undefined || first === "" ? line : Arr.append(line, textPart(first))
    )
    return Arr.appendAll(
      withFirst,
      Arr.map(rest, (text) => (text === "" ? Arr.empty<Part>() : Arr.of(textPart(text))))
    )
  })

// Each content line on its own line, then the closing delimiter on its own
// line at the current indentation, which Swift strips from every line.
const multiLine = (form: Form, contents: ReadonlyArray<Part>): Doc.Doc =>
  Doc.concat(
    Doc.text(`${form.pounds}"""`),
    ...Arr.map(lines(contents), (line) =>
      Doc.concat(
        Doc.hardline,
        ...Arr.map(line, (part, i) =>
          P.isTagged(part, "Text")
            ? Doc.text(escapeLine(form, part.text, i === line.length - 1))
            : interpolationDoc(form, part.doc)
        )
      )
    ),
    Doc.hardline,
    Doc.text(`"""${form.pounds}`)
  )

/** Prints a string literal, printing each interpolation with `interpolation`. */
export const printString = (
  node: Ast.StringLiteralExpr,
  interpolation: (segment: Ast.ExpressionSegment) => Doc.Doc
): Doc.Doc => {
  const contents = parts(node.segments, interpolation)
  const texts = Arr.flatMap(contents, (part) => (P.isTagged(part, "Text") ? [part.text] : []))
  const pounds = node.raw === true ? poundsFor(texts) : ""
  if (node.multiline !== true) {
    // A single-line literal can't span lines, interpolations included.
    const flat = Option.all(
      Arr.map(contents, (part): Option.Option<Part> =>
        P.isTagged(part, "Text") ? Option.some(part) : Option.map(flatten(part.doc), (doc) => ({ ...part, doc }))
      )
    )
    if (Option.isSome(flat)) {
      return singleLine({ multiline: false, pounds }, flat.value)
    }
  }
  return multiLine({ multiline: true, pounds }, contents)
}
