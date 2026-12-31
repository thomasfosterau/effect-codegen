/**
 * Plans a WGSL compute pass for one of effect-ext's backend-neutral kernels:
 * the module's source, its entry point, the workgroups to dispatch and the
 * uniform words to bind. Modules are specialised on dtypes and shapes, so a
 * backend can cache pipelines by source.
 *
 * Bindings are all in group 0. Element-wise, reduction, scan and histogram
 * kernels bind their inputs at 0, 1, … and the output after them. Philox
 * binds its parameters uniform (`Philox.Params`) at 0 and the output at 1.
 * Bool outputs are packed one byte per element, four to a `u32` word.
 *
 * @since 0.0.1
 */
import * as W from "./Builder.ts"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Emit from "./internal/kernels/emit.ts"
import { type Kernel as KernelT, type Spec as SpecT, workgroupSize } from "./internal/kernels/model.ts"

/**
 * A kernel description, structurally matching effect-ext's `Kernel`.
 *
 * @category models
 * @since 0.0.1
 */
export type Kernel = KernelT

/**
 * An array's dtype and shape.
 *
 * @category models
 * @since 0.0.1
 */
export type Spec = SpecT

/**
 * A kernel with no WGSL module here: a dtype WebGPU can't hold (`f64`), an
 * unknown op, or parameters out of range.
 *
 * @category errors
 * @since 0.0.1
 */
export const UnsupportedKernel = Emit.UnsupportedKernel

/**
 * @category errors
 * @since 0.0.1
 */
export type UnsupportedKernel = Emit.UnsupportedKernel

/**
 * The 64-bit key and stream of a Philox kernel, as effect-ext's
 * `Kernel.philoxWords` gives them.
 *
 * @category models
 * @since 0.0.1
 */
export type PhiloxWords = Emit.PhiloxWords

/**
 * A planned compute pass.
 *
 * @category models
 * @since 0.0.1
 */
export interface Plan {
  readonly source: string
  readonly entry: string
  /** `dispatchWorkgroups(x, y, z)`; `[0, 0, 0]` when there is nothing to do. */
  readonly workgroups: readonly [number, number, number]
  /** Words for the uniform at binding 0, for kernels that take one. */
  readonly uniform: Option.Option<Uint32Array<ArrayBuffer>>
}

const MAX_GROUPS = 65535

/**
 * The workgroups covering `invocations`, spread over `y` past WebGPU's
 * 65535-per-dimension limit.
 *
 * @category planning
 * @since 0.0.1
 */
export const workgroups = (invocations: number): readonly [number, number, number] => {
  const groups = Math.ceil(invocations / workgroupSize)
  const smallest = Math.min(groups, MAX_GROUPS)
  return groups === 0 ? [0, 0, 0] : [smallest, Math.ceil(groups / smallest), 1]
}

/**
 * Plans `kernel` over inputs with these specs, writing an array of `output`'s
 * spec. Fails with `UnsupportedKernel` for what no WGSL module here covers.
 *
 * @example
 * ```ts
 * import * as Kernel from "@thomasfosterau/effect-codegen-wgsl/Kernel"
 * import * as Effect from "effect/Effect"
 *
 * const plan = Effect.runSync(
 *   Kernel.plan({ _tag: "Binary", op: "add" }, [
 *     { dtype: "f32", shape: [4, 3] },
 *     { dtype: "f32", shape: [3] }
 *   ], { dtype: "f32", shape: [4, 3] })
 * )
 * plan.workgroups // [1, 1, 1]
 * ```
 *
 * @category planning
 * @since 0.0.1
 */
export const plan = (
  kernel: Kernel,
  inputs: ReadonlyArray<Spec>,
  output: Spec,
  options: { readonly philoxWords?: PhiloxWords } = {}
): Effect.Effect<Plan, Emit.UnsupportedKernel | W.BuilderError> =>
  Effect.gen(function* () {
    const emitted = yield* Emit.emit(kernel, inputs, output, Option.fromUndefinedOr(options.philoxWords))
    const linked = yield* W.compile(emitted.entry.name, [emitted.entry])

    return {
      source: W.print(linked),
      entry: emitted.entry.name,
      workgroups: workgroups(emitted.invocations),
      uniform: emitted.uniform
    }
  })
