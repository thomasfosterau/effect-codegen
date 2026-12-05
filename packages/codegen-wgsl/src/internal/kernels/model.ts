// The kernel descriptions of effect-ext's `Kernel` module, structurally:
// this package takes them as data and doesn't depend on effect-ext.

/** An array's element type and shape, as `Kernel.output` gives it. */
export interface Spec {
  readonly dtype: string
  readonly shape: ReadonlyArray<number>
}

/** A backend-neutral kernel, as effect-ext's `Kernel` describes it. */
export type Kernel =
  | { readonly _tag: "Unary"; readonly op: string }
  | { readonly _tag: "Binary"; readonly op: string }
  | { readonly _tag: "Reduce"; readonly op: string; readonly axis?: number | undefined }
  | { readonly _tag: "Scan"; readonly op: "cumsum"; readonly axis?: number | undefined }
  | { readonly _tag: "Histogram"; readonly bins: number; readonly min: number; readonly max: number }
  | {
      readonly _tag: "Philox"
      readonly keys: readonly [number, number]
      readonly dtype: "u32" | "f32" | "f64"
      readonly shape: ReadonlyArray<number>
    }

/** Invocations per workgroup, for every kernel. */
export const workgroupSize = 64
