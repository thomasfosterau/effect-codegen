/**
 * A stable least-significant-digit radix sort of `u32` keys, carrying a
 * `u32` value per key (an index, say), four bits per pass.
 *
 * Each of the eight passes runs three kernels, with `Params.shift` set to
 * `4 × pass` and the key and value buffers swapped between passes:
 *
 * 1. `count`, over `groups(count)` workgroups: per-workgroup digit counts,
 *    stored digit-major (`counts[digit × groups + group]`).
 * 2. `scan`, over one workgroup: turns the counts, in place, into each
 *    workgroup's first output slot for each digit.
 * 3. `scatter`, over the same workgroups as `count`: writes each key and
 *    value to its slot, keeping equal digits in order.
 *
 * Bindings are in group 0, the `Params` uniform at 0. `count`: keys at 1,
 * counts at 2. `scan`: counts at 1. `scatter`: keys at 1, values at 2, the
 * scanned counts at 3, keys out at 4 and values out at 5.
 *
 * @since 0.0.1
 */
import * as W from "./Builder.ts"

/**
 * Keys per workgroup, and invocations per workgroup.
 *
 * @category constants
 * @since 0.0.1
 */
export const blockSize = 256

/**
 * Bits sorted per pass; a sort runs `32 / bits` passes.
 *
 * @category constants
 * @since 0.0.1
 */
export const bits = 4

const RADIX = 1 << bits
const MASK = RADIX - 1

/**
 * The key count, the shift of this pass's digit and the workgroup count, in
 * the uniform.
 *
 * @category models
 * @since 0.0.1
 */
export const Params = W.struct("RadixParams", { count: W.u32, shift: W.u32, groups: W.u32 })

/**
 * The workgroups `count` and `scatter` dispatch for `count` keys: one per
 * block, spread over `y` past 65535.
 *
 * @category planning
 * @since 0.0.1
 */
export const groups = (count: number): readonly [number, number, number] => {
  const ceiling = Math.ceil(count / blockSize)
  const smallest = Math.min(ceiling, 65535)
  return ceiling === 0 ? [0, 0, 0] : [smallest, Math.ceil(ceiling / smallest), 1]
}

/**
 * The `u32` words the counts buffer holds for `count` keys.
 *
 * @category planning
 * @since 0.0.1
 */
export const countsLength = (count: number): number => RADIX * Math.ceil(count / blockSize)

const blockBuiltins = {
  lid: "local_invocation_index",
  wid: "workgroup_id",
  numGroups: "num_workgroups"
} as const

const countIo = W.group(0, {
  params: W.uniform(Params),
  keys: W.storage(W.array(W.u32)),
  counts: W.storage(W.array(W.u32), "read_write")
})

const digitCounts = W.workgroup("digitCounts", W.array(W.atomic(W.u32), RADIX))

/**
 * Counts each workgroup's digits.
 *
 * @category kernels
 * @since 0.0.1
 */
export const count = W.compute(
  "radixCount",
  { workgroupSize: blockSize, builtins: blockBuiltins },
  function* ({ lid, wid, numGroups }) {
    const { params, keys, counts } = countIo.$
    const firstExpr = yield* W.let("g", wid.y.mul(numGroups.x).add(wid.x))
    const secondExpr = yield* W.let("i", firstExpr.mul(blockSize).add(lid))
    yield* W.if(secondExpr.lt(params.$.count), function* () {
      yield* W.exec(W.atomicAdd(digitCounts.at(keys.at(secondExpr).shr(params.$.shift).and(MASK)), 1))
    })
    yield* W.workgroupBarrier
    yield* W.if(lid.lt(RADIX), function* () {
      yield* W.assign(counts.at(lid.mul(params.$.groups).add(firstExpr)), W.atomicLoad(digitCounts.at(lid)))
    })
  }
)

const scanIo = W.group(0, {
  params: W.uniform(Params),
  counts: W.storage(W.array(W.u32), "read_write")
})

const partials = W.workgroup("partials", W.array(W.u32, blockSize))

/**
 * Exclusive prefix sum of the counts, in place: each invocation sums a
 * chunk, the chunk sums are scanned in workgroup memory, and each chunk is
 * rewritten from its running total.
 *
 * @category kernels
 * @since 0.0.1
 */
export const scan = W.compute(
  "radixScan",
  { workgroupSize: blockSize, builtins: { lid: "local_invocation_index" } },
  function* ({ lid }) {
    const { params, counts } = scanIo.$
    const total = yield* W.let("total", params.$.groups.mul(RADIX))
    const chunk = yield* W.let("chunk", total.add(blockSize - 1).div(blockSize))
    const start = yield* W.let("start", W.min(lid.mul(chunk), total))
    const end = yield* W.let("end", W.min(start.add(chunk), total))
    const sum = yield* W.var("sum", W.u32(0))
    yield* W.for("j", start, end, function* (expr) {
      yield* W.compound(sum, "+=", counts.at(expr))
    })
    yield* W.assign(partials.at(lid), sum)
    yield* W.workgroupBarrier
    const offset = yield* W.var("offset", W.u32(1))
    yield* W.while(offset.lt(blockSize), function* () {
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
      const letResult = yield* W.let("c", counts.at(expr))
      yield* W.assign(counts.at(expr), running)
      yield* W.compound(running, "+=", letResult)
    })
  }
)

const scatterIo = W.group(0, {
  params: W.uniform(Params),
  keys: W.storage(W.array(W.u32)),
  values: W.storage(W.array(W.u32)),
  offsets: W.storage(W.array(W.u32)),
  keysOut: W.storage(W.array(W.u32), "read_write"),
  valuesOut: W.storage(W.array(W.u32), "read_write")
})

const digits = W.workgroup("digits", W.array(W.u32, blockSize))

/**
 * Writes each key and value to its slot. An invocation ranks its key among
 * the earlier keys of its block with the same digit, so equal digits keep
 * their order.
 *
 * @category kernels
 * @since 0.0.1
 */
export const scatter = W.compute(
  "radixScatter",
  { workgroupSize: blockSize, builtins: blockBuiltins },
  function* ({ lid, wid, numGroups }) {
    const { params, keys, values, offsets, keysOut, valuesOut } = scatterIo.$
    const firstExpr = yield* W.let("g", wid.y.mul(numGroups.x).add(wid.x))
    const secondExpr = yield* W.let("i", firstExpr.mul(blockSize).add(lid))
    const valid = yield* W.let("valid", secondExpr.lt(params.$.count))
    const key = yield* W.var("key", W.u32(0))
    const digit = yield* W.var("digit", W.u32(RADIX))
    yield* W.if(valid, function* () {
      yield* W.assign(key, keys.at(secondExpr))
      yield* W.assign(digit, key.shr(params.$.shift).and(MASK))
    })
    yield* W.assign(digits.at(lid), digit)
    yield* W.workgroupBarrier
    const rank = yield* W.var("rank", W.u32(0))
    yield* W.for("j", 0, lid, function* (expr) {
      yield* W.if(digits.at(expr).eq(digit), function* () {
        yield* W.increment(rank)
      })
    })
    yield* W.if(valid, function* () {
      const slot = yield* W.let("slot", offsets.at(digit.mul(params.$.groups).add(firstExpr)).add(rank))
      yield* W.assign(keysOut.at(slot), key)
      yield* W.assign(valuesOut.at(slot), values.at(secondExpr))
    })
  }
)
