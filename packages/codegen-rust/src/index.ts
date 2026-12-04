/**
 * Rust syntax trees and printers for effect-codegen, modelled on the `syn` crate.
 *
 * @since 0.0.0
 */

/**
 * Rust identifiers: rules, keywords and raw-identifier escaping.
 *
 * @since 0.0.0
 */
export * as Ident from "./Ident.ts"

/**
 * The Rust syntax tree, modelled on `syn`.
 *
 * @since 0.0.0
 */
export * as Ast from "./Ast.ts"

/**
 * Prints Rust syntax trees to a `Doc`.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"

/**
 * Lowers abstract operations into Rust syntax.
 *
 * @since 0.0.0
 */
export * as Lowering from "./Lowering.ts"
