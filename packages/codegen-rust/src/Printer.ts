/**
 * Prints Rust syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import type * as Ast from "./Ast.ts"
import * as lit from "./internal/lit.ts"

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * Prints an identifier as written in source, raw (`r#type`) where needed.
 *
 * @since 0.0.0
 * @category names
 */
export const ident = (id: Identifier.Identifier): Doc.Doc => Doc.text(id.text)

const identOrKeyword = (id: Identifier.Identifier | string): Doc.Doc => (P.isString(id) ? Doc.text(id) : ident(id))

/**
 * @since 0.0.0
 * @category names
 */
export const lifetime = (node: Ast.Lifetime): Doc.Doc => Doc.concat(Doc.text("'"), identOrKeyword(node.ident))

/**
 * @since 0.0.0
 * @category names
 */
export const path = (node: Ast.Path): Doc.Doc =>
  Doc.concat(
    node.leadingColon ? Doc.text("::") : Doc.empty,
    Doc.join(
      Arr.map(node.segments, (segment) => identOrKeyword(segment.ident)),
      Doc.text("::")
    )
  )

// ---------------------------------------------------------------------------
// Literals
// ---------------------------------------------------------------------------

const preferRaw = (prefer: boolean, prefix: string, value: string, cooked: () => string): string =>
  prefer ? Option.getOrElse(lit.raw(prefix, value), cooked) : cooked()

const asciiText = (bytes: ReadonlyArray<number>): Option.Option<string> =>
  Arr.every(bytes, (byte) => byte < 0x80)
    ? Option.some(Arr.map(bytes, (byte) => String.fromCharCode(byte)).join(""))
    : Option.none()

const litText: (node: Ast.Lit) => string = Match.type<Ast.Lit>().pipe(
  Match.tagsExhaustive({
    LitStr: (node) => preferRaw(node.raw === true, "r", node.value.value, () => lit.str(node.value.value)),
    LitByteStr: (node) => {
      const cooked = () => lit.byteStr(node.value)
      return node.raw === true
        ? Option.getOrElse(
            Option.flatMap(asciiText(node.value), (text) => lit.raw("br", text)),
            cooked
          )
        : cooked()
    },
    LitCStr: (node) => preferRaw(node.raw === true, "cr", node.value.value, () => `c${lit.str(node.value.value)}`),
    LitByte: (node) => lit.byte(node.value),
    LitChar: (node) => lit.charLit(node.value.value),
    LitInt: (node) => `${lit.int(node.value.value, node.base ?? "decimal")}${node.suffix ?? ""}`,
    LitFloat: (node) => `${lit.float(node.value.value)}${node.suffix ?? ""}`,
    LitBool: (node) => (node.value ? "true" : "false")
  })
)

/**
 * Prints a literal. Strings and characters are escaped so they read back as
 * the same value; integers print in their `base` (hex digits upper case).
 *
 * @since 0.0.0
 * @category literals
 */
export const literal = (node: Ast.Lit): Doc.Doc => Doc.text(litText(node))

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

const commentLines = (marker: string, comment: Trivia.Comment): Doc.Doc =>
  Doc.join(
    Arr.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? marker : `${marker} ${line}`)),
    Doc.hardline
  )

// Block comments nest in Rust, so `/* a /* b */ c */` is one comment. Text
// whose delimiters don't balance would end the comment early, or never.
const isBalanced = (text: string): boolean => {
  const final = Arr.reduce(Array.from(text.matchAll(/\/\*|\*\//g)), 0, (depth, [token]) =>
    depth < 0 ? depth : depth + (token === "/*" ? 1 : -1)
  )
  return final === 0
}

const comment: (node: Trivia.Comment) => Doc.Doc = Match.type<Trivia.Comment>().pipe(
  Match.tagsExhaustive({
    LineComment: (node) => commentLines("//", node),
    BlockComment: (node) =>
      isBalanced(node.text)
        ? Doc.concat(Doc.text("/* "), Doc.join(Arr.map(Trivia.lines(node), Doc.text), Doc.hardline), Doc.text(" */"))
        : commentLines("//", node),
    DocComment: (node) => commentLines("///", node)
  })
)

// A trailing comment shares the line with code, so it must not swallow what
// follows: line comments go to the end of the line, and a doc comment, which
// would document the next item, prints as a plain line comment.
const trailingComment: (node: Trivia.Comment) => Doc.Doc = Match.type<Trivia.Comment>().pipe(
  Match.tagsExhaustive({
    LineComment: (node) => Doc.concat(Doc.lineSuffix(Doc.concat(Doc.text(" "), comment(node))), Doc.breakParent),
    BlockComment: (node) =>
      isBalanced(node.text) && !node.text.includes("\n")
        ? Doc.concat(Doc.text(" "), comment(node))
        : trailingComment(new Trivia.LineComment({ text: node.text.replaceAll(/\r\n|\r|\n/g, " ") })),
    DocComment: (node) => trailingComment(new Trivia.BlockComment({ text: node.text }))
  })
)

/**
 * Prints the comments a node carries around its document: leading comments each on
 * their own line above it, outer doc comments as `///`, and trailing ones
 * after it on the same line. Block comments whose `/*` and `*\/` don't
 * balance print as line comments instead.
 *
 * @since 0.0.0
 * @category comments
 */
export const withTrivia = (doc: Doc.Doc, node: { readonly trivia?: Trivia.Trivia }): Doc.Doc =>
  Option.match(Option.fromUndefinedOr(node.trivia), {
    onNone: () => doc,
    onSome: (trivia) =>
      Doc.concat(
        ...Arr.map(trivia.leading, (leading) => Doc.concat(comment(leading), Doc.hardline)),
        doc,
        ...Arr.map(trivia.trailing, trailingComment)
      )
  })
