import { assert, describe, it } from "@effect/vitest"
import * as WebGpuBackend from "@thomasfosterau/effect-codegen-wgsl/WebGpuBackend"
import * as ComputeBackend from "@thomasfosterau/effect-ext/ComputeBackend"
import * as DType from "@thomasfosterau/effect-ext/DType"
import * as Kernel from "@thomasfosterau/effect-ext/Kernel"
import * as NdArray from "@thomasfosterau/effect-ext/NdArray"
import * as GpuTesting from "@thomasfosterau/effect-platform-worker-shared/GpuTesting"
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import type * as Scope from "effect/Scope"

// The fake GPU records what the backend creates and copies, but runs no
// shaders: these tests cover the host side. Results are checked against the
// CPU by `ComputeConformance` on a real device.
const withFake = <A, E>(fake: GpuTesting.FakeGpu, body: Effect.Effect<A, E, Scope.Scope>) =>
  Effect.scoped(
    Effect.flatMap(Layer.build(WebGpuBackend.layer.pipe(Layer.provideMerge(fake.layer))), (context) =>
      Effect.provideContext(body, context)
    )
  )

const pipelines = (fake: GpuTesting.FakeGpu) =>
  Array.filter(fake.created, (fakeObject) => fakeObject.kind === "computePipeline").length

const vector = (values: ReadonlyArray<number>) => NdArray.fromArray(DType.f32, [...values])

describe("WebGpuBackend", () => {
  it.effect("round-trips an array through the device", () =>
    withFake(
      GpuTesting.make(),
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const xs = yield* NdArray.fromArray(DType.i32, [
          [1, -2, 3],
          [4, 5, -6]
        ])
        const held = yield* backend.upload(xs)
        assert.strictEqual(held.backend, "webgpu")
        const back = yield* backend.download(held)
        assert.deepStrictEqual(NdArray.toArray(back), NdArray.toArray(xs))
      })
    )
  )

  it.effect("round-trips bools and a view's elements in row-major order", () =>
    withFake(
      GpuTesting.make(),
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const flags = yield* NdArray.fromArray(DType.bool, [true, false, true, true, false])
        const array = yield* NdArray.fromArray(DType.f32, [
          [1, 2],
          [3, 4]
        ])
        const bools = yield* backend.download(yield* backend.upload(flags))
        const transposed = yield* backend.download(yield* backend.upload(NdArray.transpose(array)))
        assert.deepStrictEqual(NdArray.toArray(bools), [true, false, true, true, false])
        assert.deepStrictEqual(NdArray.toArray(transposed), [
          [1, 3],
          [2, 4]
        ])
      })
    )
  )

  it.effect("compiles a kernel once and dispatches it on each run", () => {
    const fake = GpuTesting.make()
    return withFake(
      fake,
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const xs = yield* backend.upload(yield* vector([1, 2, 3]))
        const out = yield* backend.allocate(DType.f32, [3])
        yield* backend.run(Kernel.unary("exp"), [xs], out)
        yield* backend.run(Kernel.unary("exp"), [xs], out)
        assert.strictEqual(pipelines(fake), 1)
        assert.deepStrictEqual(
          Array.filter(fake.passLog, (event) => event.startsWith("compute:dispatch")),
          ["compute:dispatch 1,1,1", "compute:dispatch 1,1,1"]
        )
        yield* backend.run(Kernel.unary("log"), [xs], out)
        assert.strictEqual(pipelines(fake), 2)
      })
    )
  })

  it.effect("binds a Philox kernel's parameters as a uniform", () => {
    const fake = GpuTesting.make()
    return withFake(
      fake,
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const out = yield* backend.allocate(DType.u32, [100])
        yield* backend.run(Kernel.philox({ seed: 7, stream: 2, keys: [4, 5], dtype: "u32", shape: [100] }), [], out)
        const params = fake.created.find(
          (fakeObject) => fakeObject.kind === "buffer" && fakeObject.label.endsWith("params")
        )
        assert.isDefined(params)
        const bytes = Option.getOrElse(fake.contents(params?.label ?? ""), () => new Uint8Array(0))
        const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
        assert.deepStrictEqual([...words], [7, 0, 2, 4, 5, 100])
      })
    )
  })

  it.effect("zeroes a histogram's counts before each run", () => {
    const fake = GpuTesting.make()
    return withFake(
      fake,
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const xs = yield* backend.upload(yield* vector([]))
        const counts = yield* backend.upload(yield* NdArray.fromArray(DType.u32, [9, 9, 9]))
        yield* backend.run(Kernel.histogram({ bins: 3, min: 0, max: 1 }), [xs], counts)
        assert.deepStrictEqual(NdArray.toArray(yield* backend.download(counts)), [0, 0, 0])
        assert.isFalse(fake.passLog.some((event) => event.startsWith("compute:dispatch")))
      })
    )
  })

  it.effect("refuses f64, which WebGPU has no type for", () =>
    withFake(
      GpuTesting.make(),
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const error = yield* Effect.flip(backend.allocate(DType.f64, [4]))
        assert.strictEqual(error.reason, "WebGPU holds f32, i32, u32 and bool arrays, not f64")
      })
    )
  )

  it.effect("fails with a ComputeError when a kernel can't be planned or compiled", () => {
    const fake = GpuTesting.make()
    return withFake(
      fake,
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const flags = yield* backend.upload(yield* NdArray.fromArray(DType.bool, [true, false]))
        const out = yield* backend.allocate(DType.bool, [2])
        const unplanned = yield* Effect.flip(backend.run(Kernel.binary("less"), [flags, flags], out))
        assert.strictEqual(unplanned.operation, "run")
        assert.include(unplanned.reason, "not bool")

        fake.shaderError("fn element", "unresolved value")
        const xs = yield* backend.upload(yield* vector([1, 2]))
        const ys = yield* backend.allocate(DType.f32, [2])
        const uncompiled = yield* Effect.flip(backend.run(Kernel.unary("sqrt"), [xs], ys))
        assert.strictEqual(uncompiled._tag, "ComputeError")
      })
    )
  })

  it.effect("fails with a ComputeError once the device is lost", () => {
    const fake = GpuTesting.make()
    return withFake(
      fake,
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const held = yield* backend.upload(yield* vector([1]))
        fake.lose("unknown", "gone")
        const error = yield* Effect.flip(backend.download(held))
        assert.strictEqual(error.reason, "gone")
      })
    )
  })

  it.effect("dies on an output of the wrong signature or an array from another backend", () =>
    withFake(
      GpuTesting.make(),
      Effect.gen(function* () {
        const backend = yield* ComputeBackend.ComputeBackend
        const xs = yield* backend.upload(yield* vector([1, 2]))
        const wrong = yield* backend.allocate(DType.i32, [2])
        const onCpu = yield* ComputeBackend.cpu.upload(yield* vector([1, 2]))
        const exits = [
          yield* Effect.exit(backend.run(Kernel.unary("exp"), [xs], wrong)),
          yield* Effect.exit(backend.run(Kernel.unary("exp"), [onCpu], onCpu))
        ]
        assert.isTrue(exits.every((exit) => Exit.isFailure(exit) && Cause.hasDies(exit.cause)))
      })
    )
  )
})
