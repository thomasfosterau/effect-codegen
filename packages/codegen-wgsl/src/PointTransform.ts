/**
 * Batched 4 × 4 transforms: applies one column-major `Matrix4` to many
 * points stored as packed `[x, y, z]` triples, dividing by `w` as three.js's
 * `Vector3.applyMatrix4` does.
 *
 * Bindings in group 0: the `Params` uniform at 0, the points at 1 and the
 * output at 2 (which may be the same buffer bound twice only on backends
 * that allow it).
 *
 * @since 0.0.1
 */
import * as W from "./Builder.ts"
import { workgroups as dispatch } from "./Kernel.ts"
import { workgroupSize } from "./internal/kernels/model.ts"

/**
 * The matrix and the point count, in the uniform.
 *
 * @category models
 * @since 0.0.1
 */
export const Params = W.struct("TransformParams", { matrix: W.mat4x4f, count: W.u32 })

const io = W.group(0, {
  params: W.uniform(Params),
  points: W.storage(W.array(W.f32)),
  out: W.storage(W.array(W.f32), "read_write")
})

/**
 * The kernel.
 *
 * @category kernels
 * @since 0.0.1
 */
export const kernel = W.compute(
  "applyMatrix4",
  { workgroupSize, builtins: { gid: "global_invocation_id", groups: "num_workgroups" } },
  function* ({ gid, groups }) {
    const { params, points, out } = io.$
    const expr = yield* W.let("i", gid.y.mul(groups.x.mul(workgroupSize)).add(gid.x))
    yield* W.if(expr.lt(params.$.count), function* () {
      const at = yield* W.let("at", expr.mul(3))
      const firstExpr = yield* W.let(
        "p",
        params.$.matrix.mul(W.vec4f(points.at(at), points.at(at.add(1)), points.at(at.add(2)), 1))
      )
      const secondExpr = yield* W.let("q", firstExpr.xyz.div(firstExpr.w))
      yield* W.assign(out.at(at), secondExpr.x)
      yield* W.assign(out.at(at.add(1)), secondExpr.y)
      yield* W.assign(out.at(at.add(2)), secondExpr.z)
    })
  }
)

/**
 * The workgroups for `count` points.
 *
 * @category planning
 * @since 0.0.1
 */
export const workgroups = (count: number): readonly [number, number, number] => dispatch(count)
