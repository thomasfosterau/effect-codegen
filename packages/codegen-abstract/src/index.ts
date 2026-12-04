/**
 * Language-neutral abstract operations for effect-codegen, and the driver
 * that lowers them into each language.
 *
 * @since 0.0.0
 */

/**
 * The name of this package.
 *
 * @since 0.0.0
 * @category metadata
 */
export const packageName = "@thomasfosterau/effect-codegen-abstract"

/**
 * The type vocabulary of abstract expressions.
 *
 * @since 0.0.0
 */
export * as Type from "./Type.ts"

/**
 * Abstract expressions, statements and operations.
 *
 * @since 0.0.0
 */
export * as Ast from "./Ast.ts"

/**
 * The interface each language implements to lower abstract trees.
 *
 * @since 0.0.0
 */
export * as Lowerer from "./Lowerer.ts"

/**
 * The shared driver: naming, hoisting, loop fallbacks and collected errors.
 *
 * @since 0.0.0
 */
export * as Lowering from "./Lowering.ts"
