/**
 * Language-agnostic code generation primitives for Effect: documents, pretty-printing and file emission.
 *
 * @since 0.0.0
 */

/**
 * The name of this package.
 *
 * @since 0.0.0
 * @category metadata
 */
export const packageName = "@thomasfosterau/effect-codegen"

/**
 * A language-agnostic document algebra for pretty-printing.
 *
 * @since 0.0.0
 */
export * as Doc from "./Doc.ts"

/**
 * Lays documents out and prints them as strings.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"
