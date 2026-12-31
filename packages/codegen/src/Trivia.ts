/**
 * Comments, and the trivia field that lets any node carry them.
 *
 * @since 0.0.0
 */
import * as Schema from "effect/Schema"

const newline = /\r\n|\r|\n/

/**
 * A comment running to the end of its line (`// text`). Its text can't
 * contain a line break.
 *
 * @since 0.0.0
 * @category models
 */
export class LineComment extends Schema.TaggedClass<LineComment, { readonly LineComment: unique symbol }>()(
  "LineComment",
  {
    text: Schema.String.check(
      Schema.makeFilter((text) => !newline.test(text) || "a line comment can't contain a line break", {
        identifier: "SingleLine",
        title: "single line",
        description: "a string with no line breaks"
      })
    )
  }
) {}

/**
 * A delimited comment (`/* text *\/`), which may span lines. Whether the text
 * may contain the closing delimiter is the language's question: Rust, Swift
 * and Kotlin nest block comments, so balanced delimiters are fine there.
 *
 * @since 0.0.0
 * @category models
 */
export class BlockComment extends Schema.TaggedClass<BlockComment, { readonly BlockComment: unique symbol }>()(
  "BlockComment",
  {
    text: Schema.String
  }
) {}

/**
 * Documentation for the node that carries it, printed in the language's doc
 * syntax (`///`, `/** *\/`, KDoc, …). The text is the documentation without
 * comment markers.
 *
 * @since 0.0.0
 * @category models
 */
export class DocComment extends Schema.TaggedClass<DocComment, { readonly DocComment: unique symbol }>()("DocComment", {
  text: Schema.String
}) {}

/**
 * Any comment.
 *
 * @since 0.0.0
 * @category models
 */
export const Comment = Schema.Union([LineComment, BlockComment, DocComment])

/**
 * @since 0.0.0
 * @category models
 */
export type Comment = typeof Comment.Type

/**
 * The comments around a node: `leading` print before it, each on its own
 * line; `trailing` print after it on the same line.
 *
 * @since 0.0.0
 * @category models
 */
export class Trivia extends Schema.Class<Trivia, { readonly Trivia: unique symbol }>("Trivia")({
  leading: Schema.Array(Comment),
  trailing: Schema.Array(Comment)
}) {}

/**
 * The field to spread into a node's fields so it can carry comments. It is
 * optional, so nodes without comments stay small.
 *
 * @example
 * ```ts
 * import * as Schema from "effect/Schema"
 * import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
 *
 * class Return extends Schema.TaggedClass<Return, { readonly Return: unique symbol }>()("Return", {
 *   ...Trivia.fields
 * }) {}
 * ```
 *
 * @since 0.0.0
 * @category fields
 */
export const fields = {
  trivia: Schema.optionalKey(Trivia)
}

/**
 * Splits a comment's text into lines, for printers that prefix each one.
 *
 * @since 0.0.0
 * @category printing
 */
export const lines = (comment: Comment): ReadonlyArray<string> => comment.text.split(newline)
