import { describe, it } from "@effect/vitest"
import * as Kernel from "@thomasfosterau/effect-codegen-wgsl/Kernel"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { hasValidator, invalid } from "./validate.ts"

const f32 = (...shape: ReadonlyArray<number>): Kernel.Spec => ({ dtype: "f32", shape })
const i32 = (...shape: ReadonlyArray<number>): Kernel.Spec => ({ dtype: "i32", shape })
const bool = (...shape: ReadonlyArray<number>): Kernel.Spec => ({ dtype: "bool", shape })
const u32 = (...shape: ReadonlyArray<number>): Kernel.Spec => ({ dtype: "u32", shape })

const words = { k0: 1, k1: 2, stream: 3 }

const cases: ReadonlyArray<readonly [string, Kernel.Kernel, ReadonlyArray<Kernel.Spec>, Kernel.Spec]> = [
  ["unary-log1p", { _tag: "Unary", op: "log1p" }, [f32(8)], f32(8)],
  ["unary-negative-i32", { _tag: "Unary", op: "negative" }, [i32(8)], i32(8)],
  ["binary-add-broadcast", { _tag: "Binary", op: "add" }, [f32(4, 3), f32(3)], f32(4, 3)],
  ["binary-power-i32", { _tag: "Binary", op: "power" }, [i32(5), i32(5)], i32(5)],
  ["binary-less-packed", { _tag: "Binary", op: "less" }, [f32(2, 5), i32(2, 1)], bool(2, 5)],
  ["reduce-sum-axis", { _tag: "Reduce", op: "sum", axis: -1 }, [f32(3, 4)], f32(3)],
  ["reduce-argmax", { _tag: "Reduce", op: "argmax" }, [i32(10)], i32()],
  ["scan-cumsum-axis", { _tag: "Scan", op: "cumsum", axis: 0 }, [i32(3, 4)], i32(3, 4)],
  ["kernel-histogram", { _tag: "Histogram", bins: 10, min: -1, max: 1 }, [f32(100)], u32(10)],
  ["kernel-philox", { _tag: "Philox", keys: [4, 5], dtype: "u32", shape: [1000] }, [], u32(1000)]
]

const planned = Effect.forEach(
  cases,
  ([label, kernel, inputs, output]) =>
    Effect.map(Kernel.plan(kernel, inputs, output, { philoxWords: words }), (plan) => [label, plan] as const),
  { concurrency: 1 }
)

const refused = (kernel: Kernel.Kernel, inputs: ReadonlyArray<Kernel.Spec>, output: Kernel.Spec) =>
  Effect.flip(Kernel.plan(kernel, inputs, output)).pipe(Effect.map((entry) => entry.reason))

describe("Kernel.plan", () => {
  Array.forEach(cases, ([label, kernel, inputs, output]) =>
    it.effect(`prints the ${label} kernel`, (ctx) =>
      Effect.gen(function* () {
        const plan = yield* Kernel.plan(kernel, inputs, output, { philoxWords: words })
        yield* Effect.tryPromise({
          try: () => ctx.expect(plan.source).toMatchFileSnapshot(`./__snapshots__/${label}.wgsl`),
          catch: (cause) => ctx.expect.fail(String(cause))
        })
      })
    )
  )

  it.effect.skipIf(!hasValidator)("prints valid WGSL", (ctx) =>
    Effect.gen(function* () {
      const plans = yield* planned
      ctx.expect(invalid(Array.map(plans, ([, plan]) => plan.source))).toEqual([])
    })
  )

  it.effect("dispatches enough workgroups, packing bools four to a word", (ctx) =>
    Effect.gen(function* () {
      const all = yield* planned
      const plans = {
        get: (label: string) => Option.getOrUndefined(Array.findFirst(all, ([line]) => line === label))?.[1]
      }
      ctx.expect(plans.get("binary-less-packed")?.workgroups).toEqual([1, 1, 1])
      ctx.expect(plans.get("reduce-argmax")?.workgroups).toEqual([1, 1, 1])
      ctx.expect(Kernel.workgroups(64 * 65536)).toEqual([65535, 2, 1])
      ctx.expect(Kernel.workgroups(0)).toEqual([0, 0, 0])
      ctx
        .expect(Option.map(plans.get("kernel-philox")?.uniform ?? Option.none(), (weights) => [...weights]))
        .toEqual(Option.some([1, 2, 3, 4, 5, 1000]))
    })
  )

  it.effect("refuses what WebGPU can't run", (ctx) =>
    Effect.gen(function* () {
      ctx.expect(yield* refused({ _tag: "Unary", op: "exp" }, [{ dtype: "f64", shape: [2] }], f32(2))).toContain("f64")
      ctx.expect(yield* refused({ _tag: "Reduce", op: "min", axis: 0 }, [f32(0)], f32())).toContain("empty")
      ctx
        .expect(yield* refused({ _tag: "Histogram", bins: 4, min: 1, max: 1 }, [f32(2)], u32(4)))
        .toContain("max > min")
    })
  )
})
