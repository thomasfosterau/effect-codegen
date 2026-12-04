/**
 * Swift syntax trees and printers for effect-codegen.
 *
 * @since 0.0.0
 */

/**
 * The name of this package.
 *
 * @since 0.0.0
 * @category metadata
 */
export const packageName = "@thomasfosterau/effect-codegen-swift"

/**
 * Swift identifiers and keyword escaping.
 *
 * @since 0.0.0
 */
export * as Identifier from "./Identifier.ts"

/**
 * Swift syntax nodes.
 *
 * @since 0.0.0
 */
export * as Ast from "./Ast.ts"

/**
 * Prints Swift syntax nodes as documents.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"

/**
 * Lowers abstract operations into Swift syntax.
 *
 * @since 0.0.0
 */
export * as Lowering from "./Lowering.ts"
