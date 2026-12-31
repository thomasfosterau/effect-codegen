/**
 * C# comments and `///` documentation comments, and the trivia around a
 * node.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"

const prefixed = (prefix: string, lines: ReadonlyArray<string>): Doc.Doc =>
  Doc.join(
    Array.map(lines, (line) => Doc.text(line === "" ? prefix : `${prefix} ${line}`)),
    Doc.hardline
  )

// C# block comments don't nest: the first `*/` ends one.
const isBlockSafe = (text: string): boolean => !text.includes("*/")

/**
 * Prints a comment: `// …`, `/* … *\/`, or `///` lines for a documentation
 * comment, whose text is the XML C# documentation comments hold
 * (`<summary>…</summary>`), written as is. A block comment holding `*\/`
 * would end early, so it prints as line comments instead.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: Trivia.Comment): Doc.Doc =>
  Match.valueTags(self, {
    LineComment: (comment) => prefixed("//", [comment.text]),
    BlockComment: (comment) =>
      isBlockSafe(comment.text) ? Doc.text(`/*${comment.text}*/`) : prefixed("//", Trivia.lines(comment)),
    DocComment: (comment) => prefixed("///", Trivia.lines(comment))
  })

// A block comment on one line can sit inside a line of code.
const isInline = (comment: Trivia.Comment): boolean =>
  Predicate.isTagged(comment, "BlockComment") && isBlockSafe(comment.text) && Trivia.lines(comment).length === 1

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
