/**
 * TypeScript and JavaScript syntax trees and printers for effect-codegen.
 *
 * @since 0.0.0
 */

/**
 * TypeScript identifiers: bindings, which can't be reserved words, property
 * names, which can, and private names.
 *
 * @since 0.0.0
 */
export * as Identifier from "./Identifier.ts"

/**
 * TypeScript literals and how each is written.
 *
 * @since 0.0.0
 */
export * as Literal from "./Literal.ts"

/**
 * TypeScript comments, JSDoc and the trivia around a node.
 *
 * @since 0.0.0
 */
export * as Comment from "./Comment.ts"
