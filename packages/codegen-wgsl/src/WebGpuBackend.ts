/**
 * effect-ext's `ComputeBackend` on WebGPU: arrays stay in device buffers
 * between kernel runs, and each kernel runs as the compute pass `Kernel.plan`
 * generates, with pipelines cached by their WGSL source.
 *
 * Only this module needs effect-ext and its WebGPU runtime (optional peers),
 * so the package index leaves it out: import `./WebGpuBackend`.
 *
 * @since 0.0.1
 */
import * as ComputeBackend from "@thomasfosterau/effect-ext/ComputeBackend"
import type * as DType from "@thomasfosterau/effect-ext/DType"
import * as EKernel from "@thomasfosterau/effect-ext/Kernel"
import * as NdArray from "@thomasfosterau/effect-ext/NdArray"
import { InvalidArgumentError } from "@thomasfosterau/effect-ext/Panic"
import * as Gpu from "@thomasfosterau/effect-platform-worker-shared/Gpu"
import * as GpuBuffer from "@thomasfosterau/effect-platform-worker-shared/GpuBuffer"
import * as GpuCommands from "@thomasfosterau/effect-platform-worker-shared/GpuCommands"
import * as GpuPipeline from "@thomasfosterau/effect-platform-worker-shared/GpuPipeline"
import * as GpuResource from "@thomasfosterau/effect-platform-worker-shared/GpuResource"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import type * as Scope from "effect/Scope"
import * as Kernel from "./Kernel.ts"

/**
 * The backend's name, as its residents and errors carry it.
 *
 * @category constants
 * @since 0.0.1
 */
export const name = "webgpu"

class WebGpuResident<N extends DType.Name> implements ComputeBackend.Resident<N> {
  readonly [ComputeBackend.ResidentTypeId] = ComputeBackend.ResidentTypeId
  readonly backend = name
  readonly dtype: DType.DType<N>
  readonly shape: ReadonlyArray<number>
  readonly buffer: GPUBuffer
  readonly byteLength: number
  constructor(dtype: DType.DType<N>, shape: ReadonlyArray<number>, buffer: GPUBuffer, byteLength: number) {
    this.dtype = dtype
    this.shape = shape
    this.buffer = buffer
    this.byteLength = byteLength
  }
}

const usage = GpuBuffer.BufferUsage.STORAGE | GpuBuffer.BufferUsage.COPY_SRC | GpuBuffer.BufferUsage.COPY_DST

const elements = (shape: ReadonlyArray<number>) => shape.reduce((total, delta) => total * delta, 1)

// A binding can't be empty, and copies move whole words.
const bufferSize = (byteLength: number) => Math.max(4, Math.ceil(byteLength / 4) * 4)

const failed =
  (operation: string) =>
  (cause: { readonly message: string }): ComputeBackend.ComputeError =>
    new ComputeBackend.ComputeError({ backend: name, operation, reason: cause.message, cause })

/** Device arrays hold WGSL's 32-bit scalars, and bools as bytes. */
const holdable = (operation: string, dtype: DType.DType): Effect.Effect<void, ComputeBackend.ComputeError> =>
  dtype.wgsl || dtype.name === "bool"
    ? Effect.void
    : Effect.fail(
        new ComputeBackend.ComputeError({
          backend: name,
          operation,
          reason: `WebGPU holds f32, i32, u32 and bool arrays, not ${dtype.name}`
        })
      )

const resident = <N extends DType.Name>(operation: string, value: ComputeBackend.Resident<N>): WebGpuResident<N> => {
  if (!(value instanceof WebGpuResident)) {
    throw new InvalidArgumentError({
      operation,
      reason: `the array is held by the ${value.backend} backend, not the ${name} backend`
    })
  }
  return value
}

const deviceBuffer = <N extends DType.Name>(
  label: string,
  dtype: DType.DType<N>,
  shape: ReadonlyArray<number>,
  bytes: Option.Option<Uint8Array>
) =>
  Effect.map(
    GpuBuffer.make({
      label,
      size: bufferSize(elements(shape) * dtype.size),
      usage,
      mappedAtCreation: Option.isSome(bytes)
    }),
    (buffer) => {
      if (Option.isSome(bytes)) {
        new Uint8Array(buffer.getMappedRange()).set(bytes.value)
        buffer.unmap()
      }
      return new WebGpuResident(dtype, shape, buffer, elements(shape) * dtype.size)
    }
  )

const bytesOf = (data: DType.AnyTypedArray) => new Uint8Array(data.buffer, data.byteOffset, data.byteLength)

const wholeBuffer = (byteLength: number): GpuBuffer.LayoutLike<Uint8Array> => ({
  size: byteLength,
  read: (view, byteOffset) => new Uint8Array(view.buffer, view.byteOffset + byteOffset, byteLength),
  write: (view, byteOffset, value) => new Uint8Array(view.buffer, view.byteOffset + byteOffset).set(value)
})

const isPhilox = Schema.is(EKernel.Philox)
const isHistogram = Schema.is(EKernel.Histogram)

const specOf = (signature: EKernel.Signature): Kernel.Spec => ({
  dtype: signature.dtype.name,
  shape: signature.shape
})

/**
 * A backend on the current `GpuDevice`. It caches each kernel's plan and
 * compiled pipeline for its life, so build one per device and keep it.
 *
 * @example
 * ```ts
 * import * as WebGpuBackend from "@thomasfosterau/effect-codegen-wgsl/WebGpuBackend"
 * import * as ComputeBackend from "@thomasfosterau/effect-ext/ComputeBackend"
 * import * as DType from "@thomasfosterau/effect-ext/DType"
 * import * as Kernel from "@thomasfosterau/effect-ext/Kernel"
 * import * as NdArray from "@thomasfosterau/effect-ext/NdArray"
 * import * as Gpu from "@thomasfosterau/effect-platform-worker-shared/Gpu"
 * import * as Effect from "effect/Effect"
 * import * as Layer from "effect/Layer"
 *
 * const program = Effect.gen(function* () {
 *   const xs = yield* NdArray.fromArray(DType.f32, [1, 2, 3, 4])
 *   return yield* ComputeBackend.compute(Kernel.reduce("sum"), [xs])
 * })
 *
 * program.pipe(Effect.provide(WebGpuBackend.layer.pipe(Layer.provide(Gpu.layer()))))
 * ```
 *
 * @category constructors
 * @since 0.0.1
 */
export const make: () => Effect.Effect<ComputeBackend.Backend, never, Gpu.GpuDevice> = Effect.fn("WebGpuBackend.make")(
  function* () {
    const device = yield* Gpu.GpuDevice
    // Keyed structurally, by the kernel and its signatures.
    const plans = MutableHashMap.empty<
      readonly [EKernel.Kernel, ReadonlyArray<Kernel.Spec>, Kernel.Spec],
      Kernel.Plan
    >()
    const pipelines = MutableHashMap.empty<
      string,
      { readonly compiled: GPUComputePipeline; readonly layout: GPUBindGroupLayout }
    >()

    // Every GPU step fails with a `ComputeError`, also when the device is lost.
    const onDevice = <A, E extends { readonly message: string }>(
      operation: string,
      effect: Effect.Effect<A, E, Gpu.GpuDevice | Scope.Scope>
    ): Effect.Effect<A, ComputeBackend.ComputeError, Scope.Scope> =>
      effect.pipe(Gpu.untilLost, Effect.mapError(failed(operation)), Effect.provideService(Gpu.GpuDevice, device))

    const plan = (kernel: EKernel.Kernel, inputs: ReadonlyArray<Kernel.Spec>, output: Kernel.Spec) => {
      const key = [kernel, inputs, output] as const
      return Option.match(MutableHashMap.get(plans, key), {
        onSome: Effect.succeed,
        onNone: () =>
          Kernel.plan(
            kernel,
            inputs,
            output,
            isPhilox(kernel) ? { philoxWords: EKernel.philoxWords(kernel) } : {}
          ).pipe(
            Effect.tap((planned) => Effect.sync(() => MutableHashMap.set(plans, key, planned))),
            Effect.mapError(failed("run"))
          )
      })
    }

    // Laid out explicitly rather than "auto", which drops a binding the shader never reads.
    const pipeline = (planned: Kernel.Plan, inputs: number) =>
      Option.match(MutableHashMap.get(pipelines, planned.source), {
        onSome: Effect.succeed,
        onNone: () =>
          Effect.gen(function* () {
            const layout = yield* GpuResource.bindGroupLayout({
              label: planned.entry,
              entries: [
                ...Option.toArray(Option.map(planned.uniform, (): GPUBufferBindingLayout => ({ type: "uniform" }))),
                ...Array.from({ length: inputs }, (): GPUBufferBindingLayout => ({ type: "read-only-storage" })),
                { type: "storage" } as const
              ].map((buffer, binding) => ({ binding, visibility: GpuResource.ShaderStage.COMPUTE, buffer }))
            })
            const module = yield* GpuPipeline.shaderModule(planned.entry, planned.source)
            const compiled = yield* GpuPipeline.computePipeline({
              label: planned.entry,
              layout: yield* GpuResource.pipelineLayout({ label: planned.entry, bindGroupLayouts: [layout] }),
              compute: { module, entryPoint: planned.entry }
            })

            const entry = { compiled, layout }
            MutableHashMap.set(pipelines, planned.source, entry)
            return entry
          })
      })

    const dispatch = (
      kernel: EKernel.Kernel,
      planned: Kernel.Plan,
      inputs: ReadonlyArray<WebGpuResident<DType.Name>>,
      output: WebGpuResident<DType.Name>
    ) =>
      Effect.gen(function* () {
        // The histogram counts into its output with atomics, from zero.
        if (isHistogram(kernel)) {
          device.queue.writeBuffer(output.buffer, 0, new ArrayBuffer(bufferSize(output.byteLength)))
        }
        if (planned.workgroups[0] === 0) {
          return
        }
        const { compiled, layout } = yield* pipeline(planned, inputs.length)
        const uniform = yield* Option.match(planned.uniform, {
          onNone: () => Effect.succeedNone,
          onSome: (words) =>
            Effect.asSome(
              GpuBuffer.fromData(
                `${planned.entry} params`,
                GpuBuffer.BufferUsage.UNIFORM | GpuBuffer.BufferUsage.COPY_DST,
                words
              )
            )
        })
        const buffers = [...Option.toArray(uniform), ...inputs.map((input) => input.buffer), output.buffer]
        const group = yield* GpuResource.bindGroup({
          label: planned.entry,
          layout,
          entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } }))
        })
        yield* GpuCommands.submit(
          Effect.scoped(
            Effect.map(GpuCommands.computePass({ label: planned.entry }), (pass) => {
              pass.setPipeline(compiled)
              pass.setBindGroup(0, group)
              pass.dispatchWorkgroups(...planned.workgroups)
            })
          )
        )
      })

    const backend: ComputeBackend.Backend = {
      name,
      upload: (array) =>
        Effect.flatMap(holdable("upload", array.dtype), () =>
          onDevice(
            "upload",
            deviceBuffer(
              `${array.dtype.name} [${array.shape.join(", ")}]`,
              array.dtype,
              array.shape,
              Option.some(bytesOf(NdArray.toTypedArray(array)))
            )
          )
        ),
      allocate: (dtype, shape) =>
        Effect.flatMap(holdable("allocate", dtype), () =>
          onDevice("allocate", deviceBuffer(`${dtype.name} [${shape.join(", ")}]`, dtype, shape, Option.none()))
        ),
      run: (kernel, inputs, output) =>
        Effect.suspend(() => {
          ComputeBackend.checkSignature(kernel, inputs, output)
          const held = inputs.map((input) => resident("ComputeBackend.run", input))
          const out = resident("ComputeBackend.run", output)
          return Effect.flatMap(plan(kernel, inputs.map(specOf), specOf(output)), (planned) =>
            Effect.scoped(onDevice("run", dispatch(kernel, planned, held, out)))
          )
        }),
      download: (value) =>
        Effect.suspend(() => {
          const held = resident("ComputeBackend.download", value)
          return Effect.gen(function* () {
            const out = yield* Effect.mapError(NdArray.zeros(held.dtype, held.shape), failed("download"))
            if (held.byteLength > 0) {
              const [bytes] = yield* Effect.scoped(
                onDevice("download", GpuBuffer.read(held.backend, held.buffer, wholeBuffer(held.byteLength)))
              )
              if (bytes !== undefined) {
                bytesOf(out.data).set(bytes)
              }
            }

            return out
          })
        })
    }
    return backend
  }
)

/**
 * Installs a WebGPU backend on the current `GpuDevice` as the current
 * `ComputeBackend`.
 *
 * @category layers
 * @since 0.0.1
 */
export const layer: Layer.Layer<never, never, Gpu.GpuDevice> = Layer.effect(ComputeBackend.ComputeBackend, make())
