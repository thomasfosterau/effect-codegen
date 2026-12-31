/**
 * A broad phase on the GPU: the pairs of axis-aligned boxes that overlap,
 * through a uniform spatial hash. It finds the same pairs as effect-physics's
 * `Broadphase.spatialHash`: each box goes into every cell it covers, and a
 * pair is reported once, from the cell holding the low corner of the two
 * boxes' overlap, with the same cell hash.
 *
 * A frame runs four kernels, over `boxes(count)` workgroups unless stated,
 * with the `counts` buffer zeroed first:
 *
 * 1. `count`: each box adds its cells to its buckets' counts.
 * 2. `scan`, over one workgroup: the counts become bucket starts (with the
 *    entry total after the last bucket), copied to the cursors.
 * 3. `fill`: each box writes an entry, its index and cell, per cell.
 * 4. `collect`, over `entries(entryCapacity)` workgroups: each entry finds
 *    the later boxes in its cell whose boxes overlap, and appends the pair.
 *
 * Pairs come out unordered, as `(low, high)` box indices. Entries beyond
 * `entryCapacity` and pairs beyond `pairCapacity` are dropped; the host
 * reads the entry total (`starts[buckets]`) and the pair count back, and
 * reruns with more room when either is over.
 *
 * Bindings are in group 0, the `Params` uniform at 0. `count`: lower 1,
 * upper 2, counts 3. `scan`: counts 1, starts 2, cursors 3. `fill`: lower
 * 1, upper 2, cursors 3, objects 4, cells 5. `collect`: lower 1, upper 2,
 * starts 3, objects 4, cells 5, pairs 6, pair count 7.
 *
 * @since 0.0.1
 */
import * as W from "./Builder.ts"

/**
 * Invocations per workgroup.
 *
 * @category constants
 * @since 0.0.1
 */
export const workgroupSize = 64

/**
 * Invocations of the one `scan` workgroup.
 *
 * @category constants
 * @since 0.0.1
 */
export const scanSize = 256

/**
 * The box count, the bucket mask (buckets − 1, buckets a power of two), the
 * room for entries and pairs, and the cell edge.
 *
 * @category models
 * @since 0.0.1
 */
export const Params = W.struct("SpatialHashParams", {
  count: W.u32,
  mask: W.u32,
  entryCapacity: W.u32,
  pairCapacity: W.u32,
  cellSize: W.f32
})

const spread = (total: number): readonly [number, number, number] => {
  const groups = Math.ceil(total / workgroupSize)
  const smallest = Math.min(groups, 65535)
  return groups === 0 ? [0, 0, 0] : [smallest, Math.ceil(groups / smallest), 1]
}

/**
 * The workgroups `count` and `fill` dispatch for `count` boxes.
 *
 * @category planning
 * @since 0.0.1
 */
export const boxes = (count: number): readonly [number, number, number] => spread(count)

/**
 * The workgroups `collect` dispatches for `entryCapacity` entries.
 *
 * @category planning
 * @since 0.0.1
 */
export const entries = (entryCapacity: number): readonly [number, number, number] => spread(entryCapacity)

const builtins = { gid: "global_invocation_id", groups: "num_workgroups" } as const

type U = W.Expr<typeof W.u32>
type V3 = W.Expr<typeof W.vec3i>

const flat = (gid: W.Expr<typeof W.vec3u>, groups: W.Expr<typeof W.vec3u>): U =>
  gid.y.mul(groups.x.mul(workgroupSize)).add(gid.x)

const vec4Array = W.array(W.vec4f)

/** The integer cell holding `p`. */
const cellOf = W.fn(
  "cellOf",
  [
    ["p", W.vec4f],
    ["size", W.f32]
  ],
  W.vec3i,
  (expr, size) => W.vec3i(W.floor(expr.xyz.div(size)))
)

/** The bucket of cell `c`, as `Broadphase`'s `bucketOf`. */
const bucketOf = W.fn(
  "bucketOf",
  [
    ["c", W.vec3i],
    ["mask", W.u32]
  ],
  W.u32,
  (current: V3, mask: U) =>
    W.bitcast(W.u32, current.x)
      .mul(73856093)
      .xor(W.bitcast(W.u32, current.y).mul(19349663))
      .xor(W.bitcast(W.u32, current.z).mul(83492791))
      .and(mask)
)

const countIo = W.group(0, {
  params: W.uniform(Params),
  lower: W.storage(vec4Array),
  upper: W.storage(vec4Array),
  counts: W.storage(W.array(W.atomic(W.u32)), "read_write")
})

/**
 * Counts each box's cells into their buckets.
 *
 * @category kernels
 * @since 0.0.1
 */
export const count = W.compute("spatialHashCount", { workgroupSize, builtins }, function* ({ gid, groups }) {
  const { params, lower, upper, counts } = countIo.$
  const expr = yield* W.let("i", flat(gid, groups))
  yield* W.if(expr.lt(params.$.count), function* () {
    const lo = yield* W.let("lo", cellOf(lower.at(expr), params.$.cellSize))
    const hi = yield* W.let("hi", cellOf(upper.at(expr), params.$.cellSize))
    yield* W.for("x", lo.x, hi.x.add(1), function* (item) {
      yield* W.for("y", lo.y, hi.y.add(1), function* (other) {
        yield* W.for("z", lo.z, hi.z.add(1), function* (last) {
          yield* W.exec(W.atomicAdd(counts.at(bucketOf(W.vec3i(item, other, last), params.$.mask)), 1))
        })
      })
    })
  })
})

const scanIo = W.group(0, {
  params: W.uniform(Params),
  counts: W.storage(W.array(W.u32)),
  starts: W.storage(W.array(W.u32), "read_write"),
  cursors: W.storage(W.array(W.u32), "read_write")
})

const partials = W.workgroup("partials", W.array(W.u32, scanSize))

/**
 * Exclusive prefix sum of the bucket counts into `starts`, with the total
 * after the last bucket, and the same starts into `cursors` for `fill`.
 *
 * @category kernels
 * @since 0.0.1
 */
export const scan = W.compute(
  "spatialHashScan",
  { workgroupSize: scanSize, builtins: { lid: "local_invocation_index" } },
  function* ({ lid }) {
    const { params, counts, starts, cursors } = scanIo.$
    const total = yield* W.let("total", params.$.mask.add(1))
    const chunk = yield* W.let("chunk", total.add(scanSize - 1).div(scanSize))
    const start = yield* W.let("start", W.min(lid.mul(chunk), total))
    const end = yield* W.let("end", W.min(start.add(chunk), total))
    const sum = yield* W.var("sum", W.u32(0))
    yield* W.for("j", start, end, function* (expr) {
      yield* W.compound(sum, "+=", counts.at(expr))
    })
    yield* W.assign(partials.at(lid), sum)
    yield* W.workgroupBarrier
    const offset = yield* W.var("offset", W.u32(1))
    yield* W.while(offset.lt(scanSize), function* () {
      const below = yield* W.var("below", W.u32(0))
      yield* W.if(lid.ge(offset), function* () {
        yield* W.assign(below, partials.at(lid.sub(offset)))
      })
      yield* W.workgroupBarrier
      yield* W.compound(partials.at(lid), "+=", below)
      yield* W.workgroupBarrier
      yield* W.compound(offset, "<<=", 1)
    })
    const running = yield* W.var("running", partials.at(lid).sub(sum))
    yield* W.for("j", start, end, function* (expr) {
      yield* W.assign(starts.at(expr), running)
      yield* W.assign(cursors.at(expr), running)
      yield* W.compound(running, "+=", counts.at(expr))
    })
    yield* W.if(lid.eq(scanSize - 1), function* () {
      yield* W.assign(starts.at(total), partials.at(lid))
    })
  }
)

const fillIo = W.group(0, {
  params: W.uniform(Params),
  lower: W.storage(vec4Array),
  upper: W.storage(vec4Array),
  cursors: W.storage(W.array(W.atomic(W.u32)), "read_write"),
  objects: W.storage(W.array(W.u32), "read_write"),
  cells: W.storage(W.array(W.vec4i), "read_write")
})

/**
 * Writes an entry per cell of each box: the box, and the cell.
 *
 * @category kernels
 * @since 0.0.1
 */
export const fill = W.compute("spatialHashFill", { workgroupSize, builtins }, function* ({ gid, groups }) {
  const { params, lower, upper, cursors, objects, cells } = fillIo.$
  const expr = yield* W.let("i", flat(gid, groups))
  yield* W.if(expr.lt(params.$.count), function* () {
    const lo = yield* W.let("lo", cellOf(lower.at(expr), params.$.cellSize))
    const hi = yield* W.let("hi", cellOf(upper.at(expr), params.$.cellSize))
    yield* W.for("x", lo.x, hi.x.add(1), function* (item) {
      yield* W.for("y", lo.y, hi.y.add(1), function* (other) {
        yield* W.for("z", lo.z, hi.z.add(1), function* (last) {
          const cell = yield* W.let("cell", W.vec3i(item, other, last))
          const letResult = yield* W.let("e", W.atomicAdd(cursors.at(bucketOf(cell, params.$.mask)), 1))
          yield* W.if(letResult.lt(params.$.entryCapacity), function* () {
            yield* W.assign(objects.at(letResult), expr)
            yield* W.assign(cells.at(letResult), W.vec4i(cell, 0))
          })
        })
      })
    })
  })
})

const collectIo = W.group(0, {
  params: W.uniform(Params),
  lower: W.storage(vec4Array),
  upper: W.storage(vec4Array),
  starts: W.storage(W.array(W.u32)),
  objects: W.storage(W.array(W.u32)),
  cells: W.storage(W.array(W.vec4i)),
  pairs: W.storage(W.array(W.vec2u), "read_write"),
  pairCount: W.storage(W.array(W.atomic(W.u32)), "read_write")
})

/**
 * Each entry pairs its box with every higher-numbered box in the same cell
 * whose box overlaps it, where that cell holds the low corner of the
 * overlap.
 *
 * @category kernels
 * @since 0.0.1
 */
export const collect = W.compute("spatialHashCollect", { workgroupSize, builtins }, function* ({ gid, groups }) {
  const { params, lower, upper, starts, objects, cells, pairs, pairCount } = collectIo.$
  const expr = yield* W.let("e", flat(gid, groups))
  const used = yield* W.let("used", W.min(starts.at(params.$.mask.add(1)), params.$.entryCapacity))
  yield* W.if(expr.lt(used), function* () {
    const letResult = yield* W.let("i", objects.at(expr))
    const cell = yield* W.let("cell", cells.at(expr))
    const bucket = yield* W.let("bucket", bucketOf(cell.xyz, params.$.mask))
    const loI = yield* W.let("loI", lower.at(letResult))
    const hiI = yield* W.let("hiI", upper.at(letResult))
    yield* W.for("f", starts.at(bucket), W.min(starts.at(bucket.add(1)), used), function* (callback) {
      const value = yield* W.let("j", objects.at(callback))
      const other = yield* W.let("other", cells.at(callback))
      yield* W.if(value.le(letResult).or(W.any(other.ne(cell))), function* () {
        yield* W.continue
      })
      const loJ = yield* W.let("loJ", lower.at(value))
      const hiJ = yield* W.let("hiJ", upper.at(value))
      const apart = loI.x
        .gt(hiJ.x)
        .or(loJ.x.gt(hiI.x))
        .or(loI.y.gt(hiJ.y))
        .or(loJ.y.gt(hiI.y))
        .or(loI.z.gt(hiJ.z))
        .or(loJ.z.gt(hiI.z))
      yield* W.if(apart, function* () {
        yield* W.continue
      })
      const first = yield* W.let("first", cellOf(W.max(loI, loJ), params.$.cellSize))
      yield* W.if(W.all(first.eq(cell.xyz)), function* () {
        const slot = yield* W.let("slot", W.atomicAdd(pairCount.at(0), 1))
        yield* W.if(slot.lt(params.$.pairCapacity), function* () {
          yield* W.assign(pairs.at(slot), W.vec2u(letResult, value))
        })
      })
    })
  })
})
