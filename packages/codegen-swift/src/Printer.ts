/**
 * Prints Swift syntax nodes as `Doc`s, which the core `Printer` lays out.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as P from "effect/Predicate"
import type * as Ast from "./Ast.ts"
import { printString } from "./internal/string.ts"

const radixPrefix: Record<Ast.Radix, readonly [prefix: string, base: number]> = {
  binary: ["0b", 2],
  octal: ["0o", 8],
  decimal: ["", 10],
  hexadecimal: ["0x", 16]
}

const integerText = (node: Ast.IntegerLiteralExpr): string => {
  const [prefix, base] = radixPrefix[node.radix ?? "decimal"]
  const value = node.value.value
  if (base === 10) {
    return Literal.integerText(value)
  }
  const sign = value < 0n ? "-" : ""
  const magnitude = value < 0n ? -value : value
  return `${sign}${prefix}${magnitude.toString(base).toUpperCase()}`
}

const labeled = (node: Ast.LabeledExpr): Doc.Doc =>
  Doc.concat(node.label === undefined ? Doc.empty : Doc.text(`${node.label.text}: `), expr(node.expression))

/**
 * Prints an expression.
 *
 * @since 0.0.0
 * @category printing
 */
export const expr = (node: Ast.Expr): Doc.Doc =>
  Match.valueTags(node, {
    DeclReferenceExpr: (ref) => Doc.text(ref.baseName.text),
    IntegerLiteralExpr: (lit) => Doc.text(integerText(lit)),
    FloatLiteralExpr: (lit) => Doc.text(Literal.floatText(lit.value.value)),
    BooleanLiteralExpr: (lit) => Doc.text(lit.value.value ? "true" : "false"),
    NilLiteralExpr: () => Doc.text("nil"),
    StringLiteralExpr: (lit) =>
      printString(lit, (segment) => Doc.join(Arr.map(segment.expressions, labeled), Doc.text(", ")))
  })

// Whether a block comment's text can sit between `/*` and `*/`: Swift nests
// block comments, so every `/*` in it needs a matching `*/` after it.
const isBalanced = (text: string): boolean => {
  const depth = Arr.reduce(Arr.fromIterable(text.matchAll(/\/\*|\*\//g)), 0, (d, match) =>
    d < 0 ? d : match[0] === "/*" ? d + 1 : d - 1
  )
  return depth === 0
}

const prefixed = (prefix: string, comment: Trivia.Comment): Doc.Doc =>
  Doc.join(
    Arr.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? prefix : `${prefix} ${line}`)),
    Doc.hardline
  )

/**
 * Prints a comment: `//` for a line comment, `///` for each line of a doc
 * comment, and `/* *\/` for a block comment. A block comment whose text would
 * end the comment early or leave it open prints as `//` lines instead.
 *
 * @since 0.0.0
 * @category printing
 */
export const comment = (node: Trivia.Comment): Doc.Doc =>
  Match.valueTags(node, {
    LineComment: (c) => prefixed("//", c),
    DocComment: (c) => prefixed("///", c),
    BlockComment: (c) =>
      isBalanced(c.text)
        ? Doc.concat(Doc.text("/* "), Doc.join(Arr.map(Trivia.lines(c), Doc.text), Doc.hardline), Doc.text(" */"))
        : prefixed("//", c)
  })

const isInline = (c: Trivia.Comment): boolean => P.isTagged(c, "BlockComment") && isBalanced(c.text)

/**
 * Prints `doc`, the printed `node`, with the node's comments: each leading comment on the lines
 * before it, trailing ones after it on its last line. Trailing comments wait
 * for the end of the line unless they are all block comments, since a `//`
 * comment would swallow whatever follows it.
 *
 * @since 0.0.0
 * @category printing
 */
export const withTrivia = (node: { readonly trivia?: Trivia.Trivia }, doc: Doc.Doc): Doc.Doc => {
  const trivia = node.trivia
  if (trivia === undefined) {
    return doc
  }
  const leading = Arr.map(trivia.leading, (c) => Doc.concat(comment(c), Doc.hardline))
  const trailing = Doc.concat(...Arr.map(trivia.trailing, (c) => Doc.concat(Doc.text(" "), comment(c))))
  return Doc.concat(
    ...leading,
    doc,
    Arr.every(trivia.trailing, isInline) ? trailing : Doc.concat(Doc.lineSuffix(trailing), Doc.breakParent)
  )
}
