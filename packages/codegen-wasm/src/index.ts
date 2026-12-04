/**
 * WebAssembly text format (WAT) ASTs and printers.
 *
 * @since 0.0.0
 */

/**
 * The name of this package.
 *
 * @since 0.0.0
 * @category metadata
 */
export const packageName = "@thomasfosterau/effect-codegen-wasm"

/**
 * `$` identifiers and indices.
 *
 * @since 0.0.0
 */
export * as Id from "./Id.ts"

/**
 * Value, reference, function, table, memory and global types.
 *
 * @since 0.0.0
 */
export * as Types from "./Types.ts"

/**
 * Instructions and instruction sequences.
 *
 * @since 0.0.0
 */
export * as Instruction from "./Instruction.ts"

/**
 * Modules and their fields.
 *
 * @since 0.0.0
 */
export * as Module from "./Module.ts"

/**
 * Prints modules as WebAssembly text.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"
