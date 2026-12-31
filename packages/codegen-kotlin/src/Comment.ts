/**
 * Kotlin comments and KDoc, and the trivia around a node.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"

const delimiter = /\/\*|\*\//g

// Kotlin block comments nest, so a comment is safe exactly when its
// delimiters balance.
const isBalanced = (text: string): boolean => {
  const depths = Array.scan(text.match(delimiter) ?? [], 0, (depth, token) => depth + (token === "/*" ? 1 : -1))
  return Array.every(depths, (depth) => depth >= 0) && Array.lastNonEmpty(depths) === 0
}

const lineComments = (lines: ReadonlyArray<string>): Doc.Doc =>
  Doc.join(
    Array.map(lines, (line) => Doc.text(line === "" ? "//" : `// ${line}`)),
    Doc.hardline
  )

// KDoc is Markdown, so an HTML entity hides a delimiter without changing what renders.
const kdocText = (line: string): string => line.replace(/\*\//g, "*&#47;").replace(/\/\*/g, "&#47;*")

const kdoc = (lines: ReadonlyArray<string>): Doc.Doc =>
  lines.length === 1
    ? Doc.text(`/** ${kdocText(lines[0] ?? "")} */`)
    : Doc.concat(
        Doc.text("/**"),
        Doc.hardline,
        Doc.join(
          Array.map(lines, (line) => Doc.text(line === "" ? " *" : ` * ${kdocText(line)}`)),
          Doc.hardline
        ),
        Doc.hardline,
        Doc.text(" */")
      )

/**
 * Prints a comment: `// …`, `/* … *\/` or KDoc. A block comment whose
 * delimiters don't balance would end early or swallow the code after it, so
 * it prints as line comments instead.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: Trivia.Comment): Doc.Doc =>
  Match.valueTags(self, {
    LineComment: (comment) => lineComments([comment.text]),
    BlockComment: (comment) =>
      isBalanced(comment.text) ? Doc.text(`/*${comment.text}*/`) : lineComments(Trivia.lines(comment)),
    DocComment: (comment) => kdoc(Trivia.lines(comment))
  })

const isInline = (comment: Trivia.Comment): boolean =>
  Predicate.isTagged(comment, "BlockComment") && isBalanced(comment.text)

/**
 * Wraps the document printed for `node` in the node's comments: leading ones each on their own
 * line before it, trailing ones after it on the same line. A trailing
 * comment that runs to the end of the line is held back until the line
 * breaks, so punctuation the parent prints after the node stays before it.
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
