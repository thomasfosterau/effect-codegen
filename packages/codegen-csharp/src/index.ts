/**
 * C# syntax trees and printers for effect-codegen.
 *
 * @since 0.0.0
 */

/**
 * C# identifiers, with keywords escaped by the `@` prefix.
 *
 * @since 0.0.0
 */
export * as Identifier from "./Identifier.ts"

/**
 * C# literals and how each is written.
 *
 * @since 0.0.0
 */
export * as Literal from "./Literal.ts"

/**
 * C# comments, documentation comments and the trivia around a node.
 *
 * @since 0.0.0
 */
export * as Comment from "./Comment.ts"

/**
 * The C# syntax tree.
 *
 * @since 0.0.0
 */
export * as Ast from "./Ast.ts"

/**
 * Prints C# syntax trees to a `Doc`.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"

/**
 * Lowers abstract operations into C#.
 *
 * @since 0.0.0
 */
export * as Lowering from "./Lowering.ts"
