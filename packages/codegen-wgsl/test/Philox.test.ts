import { describe, it } from "@effect/vitest"
import * as Philox from "@thomasfosterau/effect-codegen-wgsl/Philox"
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { hasValidator, invalid } from "./validate.ts"

const kernels = [
  ["philox-u32", Philox.u32],
  ["philox-f32", Philox.f32]
] as const

const link = (label: string, entry: W.Entry) => Effect.map(W.compile(label, [entry]), W.print)

describe("Philox", () => {
  it.effect("lays its parameters out as six packed words", (ctx) =>
    Effect.sync(() => {
      ctx.expect(W.layout(Philox.Params).size).toEqual(W.layout(W.array(W.u32, 6)).size)
    })
  )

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
})
