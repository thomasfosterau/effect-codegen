/**
 * Kotlin syntax trees and printers for effect-codegen.
 *
 * @since 0.0.0
 */

/**
 * Kotlin identifiers, with hard keywords and invalid names escaped in
 * backticks.
 *
 * @since 0.0.0
 */
export * as Identifier from "./Identifier.ts"

/**
 * Kotlin literals and how each is written.
 *
 * @since 0.0.0
 */
export * as Literal from "./Literal.ts"

/**
 * Kotlin comments, KDoc and the trivia around a node.
 *
 * @since 0.0.0
 */
export * as Comment from "./Comment.ts"

/**
 * The Kotlin syntax tree.
 *
 * @since 0.0.0
 */
export * as Ast from "./Ast.ts"

/**
 * Prints Kotlin syntax trees to a `Doc`.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"
