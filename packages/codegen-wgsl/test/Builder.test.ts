import { assert, describe, expect, it } from "@effect/vitest"
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"
import * as Printer from "@thomasfosterau/effect-codegen-wgsl/Printer"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Option from "effect/Option"
import { animate } from "./crowd.ts"
import { hasValidator, invalid } from "./validate.ts"

const show = (entry: { readonly node: Parameters<typeof Printer.expression>[0] }) =>
  CorePrinter.print(Printer.expression(entry.node), { width: 200 })

const link = (label: string, entries: ReadonlyArray<W.Entry>) => Effect.map(W.compile(label, entries), W.print)

const failure = <A>(effect: Effect.Effect<A, W.BuilderError>) =>
  Effect.map(Effect.exit(effect), (exit) =>
    Exit.isFailure(exit) ? String(exit.cause) : assert.fail("expected the build to fail")
  )

// ---------------------------------------------------------------------------
// Kernels
// ---------------------------------------------------------------------------

const WG = 256

// A workgroup tree reduction: each workgroup sums its slice in shared memory
// and writes one partial sum.
const reduction = W.group(0, {
  input: W.storage(W.array(W.f32)),
  partials: W.storage(W.array(W.f32), "read_write")
})
const scratch = W.workgroup("scratch", W.array(W.f32, WG))

const reduceSum = W.compute(
  "reduceSum",
  {
    workgroupSize: WG,
    builtins: { gid: "global_invocation_id", lid: "local_invocation_index", wid: "workgroup_id" }
  },
  function* ({ gid, lid, wid }) {
    const { input, partials } = reduction.$
    const expr = yield* W.let("n", W.arrayLength(input))
    const value = yield* W.var("value", W.f32(0))
    yield* W.if(gid.x.lt(expr), function* () {
      yield* W.assign(value, input.at(gid.x))
    })
    yield* W.assign(scratch.at(lid), value)
    yield* W.workgroupBarrier
    const stride = yield* W.var("stride", W.u32(WG / 2))
    yield* W.while(stride.gt(0), function* () {
      yield* W.if(lid.lt(stride), function* () {
        yield* W.compound(scratch.at(lid), "+=", scratch.at(lid.add(stride)))
      })
      yield* W.workgroupBarrier
      yield* W.compound(stride, ">>=", 1)
    })
    yield* W.if(lid.eq(0), function* () {
      yield* W.assign(partials.at(wid.x), scratch.at(0))
    })
  }
)

// A histogram: counts per workgroup in shared atomics, then merged into the
// global bins. A float sum alongside shows the compare-exchange loop.
const BINS = 64
const HistogramParams = W.struct("HistogramParams", { lo: W.f32, hi: W.f32 })
const histogram = W.group(0, {
  params: W.uniform(HistogramParams),
  values: W.storage(W.array(W.f32)),
  bins: W.storage(W.array(W.atomic(W.u32), BINS), "read_write"),
  total: W.storage(W.atomic(W.u32), "read_write")
})
const local = W.workgroup("local", W.array(W.atomic(W.u32), BINS))

const binOf = W.fn("binOf", [["x", W.f32]], W.u32, function* (expr) {
  const { hi, lo } = histogram.$.params.$
  const letResult = yield* W.let("t", W.saturate(expr.sub(lo).div(hi.sub(lo))))

  return W.min(W.u32(letResult.mul(BINS)), BINS - 1)
})

const addFloat = W.fn("addFloat", [["x", W.f32]], W.nothing, function* (expr) {
  const total = histogram.$.total
  yield* W.loop(function* () {
    const old = yield* W.let("old", W.atomicLoad(total))
    const swap = yield* W.atomicCompareExchangeWeak(
      "swap",
      total,
      old,
      W.bitcast(W.u32, W.bitcast(W.f32, old).add(expr))
    )
    yield* W.if(swap.exchanged, function* () {
      yield* W.break
    })
  })
})

const count = W.compute(
  "count",
  { workgroupSize: BINS, builtins: { gid: "global_invocation_id", lid: "local_invocation_index" } },
  function* ({ gid, lid }) {
    const { bins, values } = histogram.$
    yield* W.if(gid.x.lt(W.arrayLength(values)), function* () {
      const expr = yield* W.let("x", values.at(gid.x))
      yield* W.exec(W.atomicAdd(local.at(binOf(expr)), 1))
      yield* addFloat(expr)
    })
    yield* W.workgroupBarrier
    yield* W.exec(W.atomicAdd(bins.at(lid), W.atomicLoad(local.at(lid))))
  }
)

// Sizes the next dispatch from a count, for `dispatchWorkgroupsIndirect`.
const indirect = W.group(0, {
  live: W.storage(W.atomic(W.u32), "read_write"),
  dispatch: W.storage(W.DispatchIndirectArgs, "read_write")
})
const BLOCK = W.override("BLOCK", W.u32, { default: 64 })

const size = W.compute("size", { workgroupSize: 1 }, function* () {
  const expr = yield* W.let("n", W.atomicLoad(indirect.$.live))
  yield* W.assign(
    indirect.$.dispatch,
    W.DispatchIndirectArgs.make({ x: expr.add(BLOCK.sub(1)).div(BLOCK), y: 1, z: 1 })
  )
})

const shaders = [
  ["crowd", [animate]],
  ["reduce", [reduceSum]],
  ["histogram", [count]],
  ["indirect", [size]]
] as const

describe("Builder", () => {
  describe("expressions", () => {
    it("lifts numbers to the type they meet", () => {
      const expr = W.u32(3)
      expect(show(expr.add(1))).toBe("3u + 1u")
      expect(show(W.f32(2).mul(3))).toBe("2.0 * 3.0")
      expect(show(W.vec3f(1, 2, 3).add(1))).toBe("vec3<f32>(1.0, 2.0, 3.0) + 1.0")
      expect(show(W.vec3f(1, 2, 3).lt(1))).toBe("vec3<f32>(1.0, 2.0, 3.0) < vec3<f32>(1.0)")
      expect(show(W.vec3u(1).shl(2))).toBe("vec3<u32>(1u) << vec3<u32>(2u)")
    })

    it("types swizzles, members and elements", () => {
      const expr = W.vec4f(1, 2, 3, 4)
      expect(expr.swizzle("zyx").type.wgsl).toBe("vec3<f32>")
      expect(expr.w.type.wgsl).toBe("f32")
      expect(W.mat3x3f().at(1).type.wgsl).toBe("vec3<f32>")
      expect(show(W.arrayOf(W.u32, [1, 2]).at(1))).toBe("array<u32, 2>(1u, 2u)[1u]")
    })

    it("types matrix arithmetic", () => {
      const expr = W.mat3x3f()
      expect(expr.mul(W.vec3f(1)).type.wgsl).toBe("vec3<f32>")
      expect(expr.mul(expr).type.wgsl).toBe("mat3x3<f32>")
      expect(expr.add(expr).type.wgsl).toBe("mat3x3<f32>")
      expect(expr.mul(2).type.wgsl).toBe("mat3x3<f32>")
    })

    it("brackets only where WGSL needs it", () => {
      const expr = W.u32(1)
      expect(show(expr.and(2).or(4))).toBe("(1u & 2u) | 4u")
      expect(show(expr.add(2).mul(3))).toBe("(1u + 2u) * 3u")
      expect(show(W.truth(true).and(false).or(true))).toBe("(true && false) || true")
    })

    it("refuses ill-typed expressions", () => {
      expect(() => W.u32(1).add(-1)).toThrow("-1 is not a u32")
      expect(() => W.vec3f(1, 2)).toThrow("given 2 components")
      expect(() => W.vec2f(1, 2).swizzle("z")).toThrow("no swizzle .z")
      expect(() => W.arrayOf(W.f32, [1]).at(1)).toThrow("out of bounds")
      expect(() => W.storage(W.atomic(W.u32))).toThrow("read_write")
    })
  })

  describe("layout", () => {
    it("follows WGSL's alignment rules", () => {
      const structType = W.struct("S", { a: W.f32, b: W.vec3f, c: W.vec2f, d: W.mat3x3f, e: W.array(W.vec3f, 2) })
      const layout = W.layout(structType)
      expect(layout.members?.map((member) => [member.name, member.offset])).toEqual([
        ["a", 0],
        ["b", 16],
        ["c", 32],
        ["d", 48],
        ["e", 96]
      ])
      expect([layout.size, layout.align]).toEqual([Option.some(128), 16])
      expect(W.layout(W.array(W.vec3f)).stride).toBe(16)
      expect(W.layout(W.array(W.vec3f)).size).toEqual(Option.none())
    })
  })

  describe("statements and linking", () => {
    it.effect("links only what entry points reach, each once, dependencies first", () =>
      Effect.gen(function* () {
        const linked = yield* W.compile("crowd", [animate])
        const names = linked.module.declarations.map((declaration) =>
          "name" in declaration ? declaration.name.text : declaration._tag
        )
        expect(names.indexOf("Person")).toBeLessThan(names.indexOf("stateOf"))
        expect(names.indexOf("stateOf")).toBeLessThan(names.indexOf("animate"))
        expect(Array.dedupe(names)).toEqual(names)
        expect(
          linked.bindings.map((binding) => [binding.binding, binding.name, binding.resource, binding.entries])
        ).toEqual([
          [0, "frame", "uniform", ["animate"]],
          [1, "people", "read-only-storage", ["animate"]],
          [2, "states", "storage", ["animate"]],
          [3, "poses", "storage", ["animate"]]
        ])
        expect(linked.entries).toEqual([{ name: "animate", stage: "compute", workgroupSize: [64, 1, 1] }])
      })
    )

    it.effect("renames repeated locals", () =>
      Effect.gen(function* () {
        const out = W.group(1, { out: W.storage(W.array(W.u32), "read_write") })
        const main = W.compute("main", { workgroupSize: 1 }, function* () {
          const firstExpr = yield* W.let("a", W.u32(1))
          const secondExpr = yield* W.let("a", firstExpr.add(1))
          yield* W.assign(out.$.out.at(0), secondExpr)
        })
        const source = yield* link("rename", [main])
        expect(source).toContain("let a_2 = a + 1u;")
      })
    )

    it.effect("refuses assigning to a value", () =>
      Effect.gen(function* () {
        const ro = W.group(0, { data: W.storage(W.array(W.u32)) })
        const main = W.compute("main", { workgroupSize: 1 }, function* () {
          yield* W.assign(ro.$.data.at(0), 1)
        })
        expect(yield* failure(W.compile("ro", [main]))).toContain("can't assign to a value")
      })
    )

    it.effect("refuses a wrong return type", () =>
      Effect.gen(function* () {
        // Typed as any type, so the mismatch reaches the builder.
        const returns: W.WType = W.f32
        const half = W.fn("half", [["x", W.u32]], returns, (expr) => expr.div(2))
        const out = W.group(0, { out: W.storage(W.array(W.f32), "read_write") })
        const main = W.compute("main", { workgroupSize: 1 }, function* () {
          yield* W.assign(out.$.out.at(0), half(4))
        })
        expect(yield* failure(W.compile("ret", [main]))).toContain("gives a u32, not a f32")
      })
    )

    it.effect("refuses two declarations with one name", () =>
      Effect.gen(function* () {
        const firstExpr = W.constant("K", W.u32(1))
        const secondExpr = W.constant("K", W.u32(2))
        const out = W.group(0, { out: W.storage(W.array(W.u32), "read_write") })
        const main = W.compute("main", { workgroupSize: 1 }, function* () {
          yield* W.assign(out.$.out.at(0), firstExpr.add(secondExpr))
        })
        expect(yield* failure(W.compile("clash", [main]))).toContain("two declarations are named K")
      })
    )

    it.effect("refuses two bindings in one slot", () =>
      Effect.gen(function* () {
        const firstGroup = W.group(0, { a: W.storage(W.array(W.u32), "read_write") })
        const secondGroup = W.group(0, { b: W.storage(W.array(W.u32), "read_write") })
        const main = W.compute("main", { workgroupSize: 1 }, function* () {
          yield* W.assign(firstGroup.$.a.at(0), secondGroup.$.b.at(0))
        })
        expect(yield* failure(W.compile("slots", [main]))).toContain("@group(0) @binding(0) holds two bindings")
      })
    )

    it.effect("refuses a local shadowing a module-scope name it uses", () =>
      Effect.gen(function* () {
        const io = W.group(0, { data: W.storage(W.array(W.u32), "read_write") })
        const main = W.compute("main", { workgroupSize: 1 }, function* () {
          const data = yield* W.let("data", W.u32(1))
          yield* W.assign(io.$.data.at(0), data)
        })
        expect(yield* failure(W.compile("shadow", [main]))).toContain("shadows the module-scope data")
      })
    )

    Array.forEach(shaders, ([label, entries]) =>
      it.effect(`prints the ${label} shader`, (ctx) =>
        Effect.gen(function* () {
          const source = yield* link(label, entries)
          yield* Effect.tryPromise({
            try: () => ctx.expect(source).toMatchFileSnapshot(`./__snapshots__/${label}.wgsl`),
            catch: (cause) => assert.fail(String(cause))
          })
        })
      )
    )

    it.effect.skipIf(!hasValidator)("prints valid WGSL", () =>
      Effect.gen(function* () {
        const sources = yield* Effect.forEach(shaders, ([label, entries]) => link(label, entries), { concurrency: 1 })
        expect(invalid(sources)).toEqual([])
      })
    )
  })
})
