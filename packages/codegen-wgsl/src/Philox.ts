/**
 * Philox4x32-10 on the GPU, matching effect-ext's `Random.keyedPhilox`:
 * element `i` is `keyedPhilox(seed, { stream }).u32(i, b, c)`, and an `f32`
 * element is its top 24 bits over 2^24.
 *
 * @since 0.0.1
 */
import * as W from "./Builder.ts"

const M0 = 0xd2511f53
const M1 = 0xcd9e8d57
const W0 = 0x9e3779b9
const W1 = 0xbb67ae85

/**
 * The words a Philox kernel reads, in its uniform buffer: the key, the
 * stream, the counter's second and third words, and the element count.
 *
 * @category models
 * @since 0.0.1
 */
export const Params = W.struct("PhiloxParams", {
  k0: W.u32,
  k1: W.u32,
  stream: W.u32,
  b: W.u32,
  c: W.u32,
  count: W.u32
})

/** The high word of a 32 × 32-bit product, from 16-bit halves: WGSL has no 64-bit integers. */
const mulhi = W.fn(
  "mulhi",
  [
    ["a", W.u32],
    ["b", W.u32]
  ],
  W.u32,
  function* (left, right) {
    const a0 = yield* W.let("a0", left.and(0xffff))
    const a1 = yield* W.let("a1", left.shr(16))
    const b0 = yield* W.let("b0", right.and(0xffff))
    const b1 = yield* W.let("b1", right.shr(16))
    const mid1 = yield* W.let("mid1", a1.mul(b0))
    const mid2 = yield* W.let("mid2", a0.mul(b1))
    const carry = yield* W.let("carry", a0.mul(b0).shr(16).add(mid1.and(0xffff)).add(mid2.and(0xffff)).shr(16))

    return a1.mul(b1).add(mid1.shr(16)).add(mid2.shr(16)).add(carry)
  }
)

/** The first word of the Philox4x32-10 block for counter `(a, b, c, stream)`. */
const philox = W.fn(
  "philox",
  [
    ["a", W.u32],
    ["p", Params]
  ],
  W.u32,
  function* (firstExpr, secondExpr) {
    const k0 = yield* W.var("k0", secondExpr.$.k0)
    const k1 = yield* W.var("k1", secondExpr.$.k1)
    const c0 = yield* W.var("c0", firstExpr)
    const c1 = yield* W.var("c1", secondExpr.$.b)
    const c2 = yield* W.var("c2", secondExpr.$.c)
    const c3 = yield* W.var("c3", secondExpr.$.stream)
    yield* W.for("round", 0, 10, function* () {
      const hi0 = yield* W.let("hi0", mulhi(W.u32(M0), c0))
      const lo0 = yield* W.let("lo0", W.u32(M0).mul(c0))
      const hi1 = yield* W.let("hi1", mulhi(W.u32(M1), c2))
      const lo1 = yield* W.let("lo1", W.u32(M1).mul(c2))
      yield* W.assign(c0, hi1.xor(c1).xor(k0))
      yield* W.assign(c1, lo1)
      yield* W.assign(c2, hi0.xor(c3).xor(k1))
      yield* W.assign(c3, lo0)
      yield* W.compound(k0, "+=", W0)
      yield* W.compound(k1, "+=", W1)
    })

    return c0
  }
)

/**
 * The workgroup size of the Philox kernels. Dispatch
 * `ceil(count / 64)` workgroups, split over `x` and `y` past 65535.
 *
 * @category constants
 * @since 0.0.1
 */
export const workgroupSize = 64

const fill = (name: string, element: W.WType, convert: (word: W.Expr<W.ScalarT<"u32">>) => W.Expr<W.WType>) => {
  const io = W.group(0, { params: W.uniform(Params), out: W.storage(W.array(element), "read_write") })
  return W.compute(
    name,
    { workgroupSize, builtins: { gid: "global_invocation_id", groups: "num_workgroups" } },
    function* ({ gid, groups }) {
      const { params, out } = io.$
      const expr = yield* W.let("i", gid.y.mul(groups.x.mul(workgroupSize)).add(gid.x))
      yield* W.if(expr.lt(params.$.count), function* () {
        yield* W.assign(out.at(expr), convert(philox(expr, params)))
      })
    }
  )
}

/**
 * Fills `out: array<u32>` with keyed Philox words.
 *
 * @category kernels
 * @since 0.0.1
 */
export const u32 = fill("philoxU32", W.u32, (word) => word)

/**
 * Fills `out: array<f32>` with uniforms in `[0, 1)`, 24 bits each.
 *
 * @category kernels
 * @since 0.0.1
 */
export const f32 = fill("philoxF32", W.f32, (word) => W.f32(word.shr(8)).mul(1 / 16777216))
