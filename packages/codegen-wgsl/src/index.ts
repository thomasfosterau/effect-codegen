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

/**
 * Plans a WebGPU compute pass for one of effect-ext's backend-neutral kernels.
 *
 * @since 0.0.1
 */
export * as Kernel from "./Kernel.ts"

/**
 * Tiled `f32` matrix multiplication.
 *
 * @since 0.0.1
 */
export * as Matmul from "./Matmul.ts"

/**
 * Philox4x32-10 fills matching effect-ext's keyed Philox.
 *
 * @since 0.0.1
 */
export * as Philox from "./Philox.ts"

/**
 * One 4 × 4 matrix applied to many points.
 *
 * @since 0.0.1
 */
export * as PointTransform from "./PointTransform.ts"

/**
 * A stable radix sort of `u32` keys with values.
 *
 * @since 0.0.1
 */
export * as RadixSort from "./RadixSort.ts"

/**
 * A spatial-hash broad phase: the overlapping pairs among many boxes.
 *
 * @since 0.0.1
 */
export * as SpatialHash from "./SpatialHash.ts"

/**
 * Many independent XPBD worlds stepped at once, one per invocation.
 *
 * @since 0.0.1
 */
export * as Xpbd from "./Xpbd.ts"
