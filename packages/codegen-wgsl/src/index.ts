/**
 * WGSL (WebGPU Shading Language) syntax trees and printers.
 *
 * @since 0.0.0
 */

/**
 * The name of this package.
 *
 * @since 0.0.0
 * @category metadata
 */
export const packageName = "@thomasfosterau/effect-codegen-wgsl"

/**
 * WGSL identifier rules: reserved words are refused, since WGSL can't escape
 * them.
 *
 * @since 0.0.0
 */
export * as Identifier from "./Identifier.ts"

/**
 * WGSL syntax nodes: types, expressions and statements.
 *
 * @since 0.0.0
 */
export * as Ast from "./Ast.ts"

/**
 * WGSL module scope: attributes, directives, declarations and whole modules.
 *
 * @since 0.0.0
 */
export * as Declaration from "./Declaration.ts"

/**
 * Prints WGSL syntax nodes as documents.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"

/**
 * Typed WGSL built with Effect: types, expressions, statements, functions,
 * bindings and compute entry points, linked into a module.
 *
 * @since 0.0.1
 */
export * as Builder from "./Builder.ts"
