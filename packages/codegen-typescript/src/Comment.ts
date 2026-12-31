/**
 * TypeScript comments and JSDoc, and the trivia around a node.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"

// JavaScript also ends a line at the line and paragraph separators.
const lineTerminator = /\r\n|[\r\n\u2028\u2029]/

const lines = (text: string): ReadonlyArray<string> => text.split(lineTerminator)

// Block comments don't nest: the first `*/` ends one.
const isSafeBlock = (text: string): boolean => !text.includes("*/")

const lineComments = (text: string): Doc.Doc =>
  Doc.join(
    Array.map(lines(text), (line) => Doc.text(line === "" ? "//" : `// ${line}`)),
    Doc.hardline
  )

// JSDoc is Markdown, so an HTML entity hides the delimiter without changing what renders.
const jsdocText = (line: string): string => line.replace(/\*\//g, "*&#47;")

const jsdoc = (text: string): Doc.Doc => {
  const docLines = lines(text)
  return docLines.length === 1
    ? Doc.text(`/** ${jsdocText(docLines[0] ?? "")} */`)
    : Doc.concat(
        Doc.text("/**"),
        Doc.hardline,
        Doc.join(
          Array.map(docLines, (line) => Doc.text(line === "" ? " *" : ` * ${jsdocText(line)}`)),
          Doc.hardline
        ),
        Doc.hardline,
        Doc.text(" */")
      )
}

/**
 * Prints a comment: `// …`, `/* … *\/` or JSDoc. A block comment holding
 * `*\/` would end early, so it prints as line comments instead; a line
 * comment holding a line or paragraph separator prints as several.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: Trivia.Comment): Doc.Doc =>
  Match.valueTags(self, {
    LineComment: (comment) => lineComments(comment.text),
    BlockComment: (comment) =>
      isSafeBlock(comment.text) ? Doc.text(`/*${comment.text}*/`) : lineComments(comment.text),
    DocComment: (comment) => jsdoc(comment.text)
  })

const isInline = (comment: Trivia.Comment): boolean =>
  Predicate.isTagged(comment, "BlockComment") && isSafeBlock(comment.text) && !lineTerminator.test(comment.text)

/**
 * Wraps the document printed for `node` in the node's comments: leading ones
 * each on their own line before it, trailing ones after it on the same line.
 * A trailing comment that runs to the end of the line is held back until the
 * line breaks, so punctuation the parent prints after the node stays before
 * it.
 *
 * @since 0.0.0
 * @category printing
 */
export const withTrivia = (doc: Doc.Doc, node: { readonly trivia?: Trivia.Trivia }): Doc.Doc => {
  const trivia = node.trivia
  if (trivia === undefined) {
    return doc
  }
  const leading = Array.map(trivia.leading, (comment) => Doc.concat(print(comment), Doc.hardline))
  const trailing = Array.map(trivia.trailing, (comment) =>
    isInline(comment)
      ? Doc.concat(Doc.text(" "), print(comment))
      : Doc.concat(Doc.lineSuffix(Doc.concat(Doc.text(" "), print(comment))), Doc.breakParent)
  )
  return Doc.concat(...leading, doc, ...trailing)
}
