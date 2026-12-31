import { describe, it } from "@effect/vitest"
import * as Matmul from "@thomasfosterau/effect-codegen-wgsl/Matmul"
import * as RadixSort from "@thomasfosterau/effect-codegen-wgsl/RadixSort"
import * as PointTransform from "@thomasfosterau/effect-codegen-wgsl/PointTransform"
import * as SpatialHash from "@thomasfosterau/effect-codegen-wgsl/SpatialHash"
import * as Xpbd from "@thomasfosterau/effect-codegen-wgsl/Xpbd"
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { hasValidator, invalid } from "./validate.ts"

const kernels = [
  ["matmul", Matmul.kernel],
  ["transform", PointTransform.kernel],
  ["radix-count", RadixSort.count],
  ["radix-scan", RadixSort.scan],
  ["radix-scatter", RadixSort.scatter],
  ["spatial-hash-count", SpatialHash.count],
  ["spatial-hash-scan", SpatialHash.scan],
  ["spatial-hash-fill", SpatialHash.fill],
  ["spatial-hash-collect", SpatialHash.collect],
  ["xpbd-step", Xpbd.kernel]
] as const

const link = (label: string, entry: W.Entry) => Effect.map(W.compile(label, [entry]), W.print)

describe("specialised kernels", () => {
  Array.forEach(kernels, ([label, entry]) =>
    it.effect(`prints the ${label} kernel`, (ctx) =>
      Effect.gen(function* () {
        const source = yield* link(label, entry)
        yield* Effect.tryPromise({
          try: () => ctx.expect(source).toMatchFileSnapshot(`./__snapshots__/${label}.wgsl`),
          catch: (cause) => ctx.expect.fail(String(cause))
        })
      })
    )
  )

  it.effect.skipIf(!hasValidator)("prints valid WGSL", (ctx) =>
    Effect.gen(function* () {
      const sources = yield* Effect.forEach(kernels, ([label, entry]) => link(label, entry), { concurrency: 1 })
      ctx.expect(invalid(sources)).toEqual([])
    })
  )

  it.effect("lays out uniforms and dispatches tiles", (ctx) =>
    Effect.sync(() => {
      ctx.expect(W.layout(PointTransform.Params).size).toEqual(Option.some(80))
      ctx.expect(W.layout(Matmul.Params).size).toEqual(Option.some(12))
      ctx.expect(Matmul.workgroups(33, 16)).toEqual([1, 3, 1])
      ctx.expect(Matmul.workgroups(0, 16)).toEqual([0, 0, 0])
      ctx.expect(RadixSort.groups(257)).toEqual([2, 1, 1])
      ctx.expect(RadixSort.countsLength(257)).toBe(32)
    })
  )
})
