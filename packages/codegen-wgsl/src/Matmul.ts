/**
 * Tiled `f32` matrix multiplication, `C = A × B` over row-major arrays, with
 * 16 × 16 tiles staged in workgroup memory.
 *
 * Bindings in group 0: the `Params` uniform at 0, `A` at 1, `B` at 2 and `C`
 * at 3. Dispatch `workgroups(m, n)`.
 *
 * @since 0.0.1
 */
import * as W from "./Builder.ts"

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
    const { params, a: firstExpr, b: secondExpr, c: thirdExpr } = io.$
    const { m: fourthExpr, n: fifthExpr, k: sixthExpr } = params.$
    const row = yield* W.let("row", wid.y.mul(tile).add(lid.y))
    const col = yield* W.let("col", wid.x.mul(tile).add(lid.x))
    const slot = yield* W.let("slot", lid.y.mul(tile).add(lid.x))
    const acc = yield* W.var("acc", W.f32(0))
    const tiles = yield* W.let("tiles", sixthExpr.add(tile - 1).div(tile))
    yield* W.for("t", 0, tiles, function* (expr) {
      const ac = yield* W.let("ac", expr.mul(tile).add(lid.x))
      const br = yield* W.let("br", expr.mul(tile).add(lid.y))
      yield* W.assign(tileA.at(slot), 0)
      yield* W.assign(tileB.at(slot), 0)
      yield* W.if(row.lt(fourthExpr).and(ac.lt(sixthExpr)), function* () {
        yield* W.assign(tileA.at(slot), firstExpr.at(row.mul(sixthExpr).add(ac)))
      })
      yield* W.if(br.lt(sixthExpr).and(col.lt(fifthExpr)), function* () {
        yield* W.assign(tileB.at(slot), secondExpr.at(br.mul(fifthExpr).add(col)))
      })
      yield* W.workgroupBarrier
      yield* W.for("e", 0, tile, function* (entry) {
        yield* W.compound(acc, "+=", tileA.at(lid.y.mul(tile).add(entry)).mul(tileB.at(entry.mul(tile).add(lid.x))))
      })
      yield* W.workgroupBarrier
    })
    yield* W.if(row.lt(fourthExpr).and(col.lt(fifthExpr)), function* () {
      yield* W.assign(thirdExpr.at(row.mul(fifthExpr).add(col)), acc)
    })
  }
)

/**
 * The workgroups for an `m × n` result.
 *
 * @category planning
 * @since 0.0.1
 */
export const workgroups = (left: number, right: number): readonly [number, number, number] =>
  left === 0 || right === 0 ? [0, 0, 0] : [Math.ceil(right / tile), Math.ceil(left / tile), 1]
