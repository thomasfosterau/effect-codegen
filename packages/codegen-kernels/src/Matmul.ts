/**
 * Tiled `f32` matrix multiplication, `C = A × B` over row-major arrays, with
 * 16 × 16 tiles staged in workgroup memory.
 *
 * Bindings in group 0: the `Params` uniform at 0, `A` at 1, `B` at 2 and `C`
 * at 3. Dispatch `workgroups(m, n)`.
 *
 * @since 0.0.1
 */
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"

/**
 * The side of a tile, and of the workgroup.
 *
 * @category constants
 * @since 0.0.1
 */
export const tile = 16

/**
 * The sizes, in the uniform: `A` is `m × k` and `B` is `k × n`.
 *
 * @category models
 * @since 0.0.1
 */
export const Params = W.struct("MatmulParams", { m: W.u32, n: W.u32, k: W.u32 })

const io = W.group(0, {
  params: W.uniform(Params),
  a: W.storage(W.array(W.f32)),
  b: W.storage(W.array(W.f32)),
  c: W.storage(W.array(W.f32), "read_write")
})

const tileA = W.workgroup("tileA", W.array(W.f32, tile * tile))
const tileB = W.workgroup("tileB", W.array(W.f32, tile * tile))

/**
 * The kernel.
 *
 * @category kernels
 * @since 0.0.1
 */
export const kernel = W.compute(
  "matmul",
  { workgroupSize: [tile, tile], builtins: { lid: "local_invocation_id", wid: "workgroup_id" } },
  function* ({ lid, wid }) {
    const { params, a, b, c } = io.$
    const { m, n, k } = params.$
    const row = yield* W.let("row", wid.y.mul(tile).add(lid.y))
    const col = yield* W.let("col", wid.x.mul(tile).add(lid.x))
    const slot = yield* W.let("slot", lid.y.mul(tile).add(lid.x))
    const acc = yield* W.var("acc", W.f32(0))
    const tiles = yield* W.let("tiles", k.add(tile - 1).div(tile))
    yield* W.for("t", 0, tiles, function* (t) {
      const ac = yield* W.let("ac", t.mul(tile).add(lid.x))
      const br = yield* W.let("br", t.mul(tile).add(lid.y))
      yield* W.assign(tileA.at(slot), 0)
      yield* W.assign(tileB.at(slot), 0)
      yield* W.if(row.lt(m).and(ac.lt(k)), function* () {
        yield* W.assign(tileA.at(slot), a.at(row.mul(k).add(ac)))
      })
      yield* W.if(br.lt(k).and(col.lt(n)), function* () {
        yield* W.assign(tileB.at(slot), b.at(br.mul(n).add(col)))
      })
      yield* W.workgroupBarrier
      yield* W.for("e", 0, tile, function* (e) {
        yield* W.compound(acc, "+=", tileA.at(lid.y.mul(tile).add(e)).mul(tileB.at(e.mul(tile).add(lid.x))))
      })
      yield* W.workgroupBarrier
    })
    yield* W.if(row.lt(m).and(col.lt(n)), function* () {
      yield* W.assign(c.at(row.mul(n).add(col)), acc)
    })
  }
)

/**
 * The workgroups for an `m × n` result.
 *
 * @category planning
 * @since 0.0.1
 */
export const workgroups = (m: number, n: number): readonly [number, number, number] =>
  m === 0 || n === 0 ? [0, 0, 0] : [Math.ceil(n / tile), Math.ceil(m / tile), 1]
