import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"

/**
 * The one-line form of `doc`, as the printer would lay it out flat, or `None`
 * when it can't be one line: it holds a hard line break, text with a newline
 * or a line suffix (a trailing comment would swallow what follows it).
 */
export const flatten = (doc: Doc.Doc): Option.Option<Doc.Doc> =>
  Match.valueTags(doc, {
    Empty: Option.some,
    Text: (text) => (text.text.includes("\n") ? Option.none() : Option.some(text)),
    Line: (line) => Option.some(line.soft ? Doc.empty : Doc.text(" ")),
    HardLine: () => Option.none(),
    Concat: (concat) => Option.map(Option.all(Array.map(concat.docs, flatten)), (docs) => Doc.concat(...docs)),
    Indent: (indent) => flatten(indent.doc),
    Nest: (nest) => flatten(nest.doc),
    Align: (align) => flatten(align.doc),
    Group: (group) => flatten(group.doc),
    IfBreak: (ifBreak) => flatten(ifBreak.flat),
    LineSuffix: () => Option.none(),
    BreakParent: () => Option.some(Doc.empty)
  })
