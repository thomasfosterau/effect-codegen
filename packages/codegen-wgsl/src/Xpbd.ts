/**
 * effect-physics's `Xpbd` step on the GPU, for many independent worlds at
 * once: a crowd of ragdolls, say. One invocation steps one world, solving
 * its constraints in the same order as the CPU solver, so the two agree to
 * `f32` precision; the parallelism is across worlds.
 *
 * Every world's bodies, joints, distance constraints and drives are packed
 * back to back (`pack`), stepped by `kernel` over `workgroups(worlds)`
 * workgroups, and read back into the worlds (`unpack`). Collisions between
 * bodies aren't solved here (`SpatialHash` finds the pairs for a scene with
 * many); ground contacts, with friction and rolling resistance, are.
 *
 * Bindings are in group 0: the `Params` uniform at 0, bodies at 1 (read and
 * written), then colliders, joints, distances, drives and worlds at 2 to 6.
 *
 * @since 0.0.1
 */
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Option from "effect/Option"
import * as W from "./Builder.ts"

type F = W.Expr<typeof W.f32>
type I = W.Expr<typeof W.i32>
type V3 = W.Expr<typeof W.vec3f>
type Q = W.Expr<typeof W.vec4f>

/**
 * Invocations per workgroup.
 *
 * @category constants
 * @since 0.0.1
 */
export const workgroupSize = 64

/**
 * A body's state, written back by each step.
 *
 * @category models
 * @since 0.0.1
 */
export const Body = W.struct("XpbdBody", {
  position: W.vec3f,
  orientation: W.vec4f,
  velocity: W.vec3f,
  angularVelocity: W.vec3f,
  previousPosition: W.vec3f,
  previousOrientation: W.vec4f
})

/**
 * A body's fixed properties: inverse mass and principal inverse inertia
 * (zero for a static body), and its capsule's ends and radius.
 *
 * @category models
 * @since 0.0.1
 */
export const Collider = W.struct("XpbdCollider", {
  inverseInertia: W.vec3f,
  inverseMass: W.f32,
  endA: W.vec3f,
  radius: W.f32,
  endB: W.vec3f
})

/**
 * A joint between two bodies (indices across every world). `kind` is 0 for
 * a free ball joint, 1 for a hinge (`axis`, `limitMin` to `limitMax`) and 2
 * for a cone (`limitMax`). `load` is −1 when the muscle has none.
 *
 * @category models
 * @since 0.0.1
 */
export const Joint = W.struct("XpbdJoint", {
  parent: W.i32,
  child: W.i32,
  kind: W.u32,
  omega: W.f32,
  inParent: W.vec3f,
  limitMin: W.f32,
  inChild: W.vec3f,
  limitMax: W.f32,
  axis: W.vec3f,
  zeta: W.f32,
  aim: W.vec4f,
  load: W.f32
})

/**
 * Two points held `length` apart; a body of −1 is the world.
 *
 * @category models
 * @since 0.0.1
 */
export const Distance = W.struct("XpbdDistance", {
  a: W.i32,
  b: W.i32,
  length: W.f32,
  compliance: W.f32,
  pointA: W.vec3f,
  pointB: W.vec3f
})

/**
 * A drive holding a body towards a pose, with its load resolved: the mass
 * and inertia it holds, and their ratios to the body's own.
 *
 * @category models
 * @since 0.0.1
 */
export const Drive = W.struct("XpbdDrive", {
  body: W.i32,
  omega: W.f32,
  zeta: W.f32,
  mass: W.f32,
  position: W.vec3f,
  inertia: W.f32,
  orientation: W.vec4f,
  massRatio: W.f32,
  inertiaRatio: W.f32
})

/**
 * A world's ranges in the packed arrays and its settings.
 *
 * @category models
 * @since 0.0.1
 */
export const World = W.struct("XpbdWorld", {
  bodyStart: W.u32,
  bodyCount: W.u32,
  jointStart: W.u32,
  jointCount: W.u32,
  distanceStart: W.u32,
  distanceCount: W.u32,
  driveStart: W.u32,
  driveCount: W.u32,
  gravity: W.vec3f,
  friction: W.f32,
  ground: W.vec4f,
  hasGround: W.u32,
  contactIterations: W.u32,
  rollingFriction: W.f32
})

/**
 * The substep length, the substeps per step and the number of worlds.
 *
 * @category models
 * @since 0.0.1
 */
export const Params = W.struct("XpbdParams", { h: W.f32, substeps: W.u32, worlds: W.u32 })

const io = W.group(0, {
  params: W.uniform(Params),
  bodies: W.storage(W.array(Body), "read_write"),
  colliders: W.storage(W.array(Collider)),
  joints: W.storage(W.array(Joint)),
  distances: W.storage(W.array(Distance)),
  drives: W.storage(W.array(Drive)),
  worlds: W.storage(W.array(World))
})

// The world being stepped's friction settings, for the contact helpers.
const friction = W.privateVar("friction", W.f32)
const rollingFriction = W.privateVar("rollingFriction", W.f32)

const body = (other: I) => io.$.bodies.at(other).$
const collider = (other: I) => io.$.colliders.at(other).$

/** `v` rotated by unit quaternion `q`. */
const rotate = W.fn(
  "rotate",
  [
    ["q", W.vec4f],
    ["v", W.vec3f]
  ],
  W.vec3f,
  function* (query: Q, value: V3) {
    const expr = yield* W.let("t", W.cross(query.xyz, value).mul(2))
    yield* W.return(value.add(expr.mul(query.w)).add(W.cross(query.xyz, expr)))
  }
)

const conj = (query: Q): Q => W.vec4f(query.xyz.neg(), query.w)

/** `a ⊗ b`. */
const multiply = W.fn(
  "multiply",
  [
    ["a", W.vec4f],
    ["b", W.vec4f]
  ],
  W.vec4f,
  (left: Q, right: Q) =>
    W.vec4f(
      left.w.mul(right.x).add(left.x.mul(right.w)).add(left.y.mul(right.z)).sub(left.z.mul(right.y)),
      left.w.mul(right.y).sub(left.x.mul(right.z)).add(left.y.mul(right.w)).add(left.z.mul(right.x)),
      left.w.mul(right.z).add(left.x.mul(right.y)).sub(left.y.mul(right.x)).add(left.z.mul(right.w)),
      left.w.mul(right.w).sub(left.x.mul(right.x)).sub(left.y.mul(right.y)).sub(left.z.mul(right.z))
    )
)

/** Unit `q` turned by the small rotation vector `r`, renormalised. */
const spin = W.fn(
  "spin",
  [
    ["q", W.vec4f],
    ["r", W.vec3f]
  ],
  W.vec4f,
  function* (query: Q, result: V3) {
    const next = yield* W.let("next", query.add(multiply(W.vec4f(result, 0), query).mul(0.5)))
    const expr = yield* W.let("l", W.length(next))
    yield* W.return(W.select(next, next.div(expr), expr.gt(0)))
  }
)

/** The rotation vector of unit `q`, the short way round. */
const rotationVector = W.fn("rotationVector", [["q", W.vec4f]], W.vec3f, function* (query: Q) {
  const expr = yield* W.let("s", W.select(W.f32(1), W.f32(-1), query.w.lt(0)))
  const sine = yield* W.let("sine", W.length(query.xyz))
  yield* W.if(sine.lt(1e-9), function* () {
    yield* W.return(query.xyz.mul(expr.mul(2)))
  })
  yield* W.return(query.xyz.mul(expr.mul(W.atan2(sine, W.abs(query.w)).mul(2).div(sine))))
})

const isDynamic = W.fn("isDynamic", [["b", W.i32]], W.bool, function* (other: I) {
  yield* W.if(other.lt(0), function* () {
    yield* W.return(false)
  })
  yield* W.return(collider(other).inverseMass.gt(0))
})

/** Body `b`'s inverse inertia applied to world vector `v`. */
const inverseInertia = W.fn(
  "inverseInertia",
  [
    ["b", W.i32],
    ["v", W.vec3f]
  ],
  W.vec3f,
  function* (other: I, value: V3) {
    const expr = yield* W.let("q", body(other).orientation)
    yield* W.return(rotate(expr, rotate(conj(expr), value).mul(collider(other).inverseInertia)))
  }
)

/** Generalised inverse mass of body `b` for a push along unit `n` at offset `r`. */
const linearWeight = W.fn(
  "linearWeight",
  [
    ["b", W.i32],
    ["r", W.vec3f],
    ["n", W.vec3f]
  ],
  W.f32,
  function* (other: I, result: V3, node: V3) {
    yield* W.if(isDynamic(other).not(), function* () {
      yield* W.return(0)
    })
    const rn = yield* W.let("rn", W.cross(result, node))
    yield* W.return(collider(other).inverseMass.add(W.dot(rn, inverseInertia(other, rn))))
  }
)

/** Generalised inverse mass of body `b` for a turn about unit `n`. */
const angularWeight = W.fn(
  "angularWeight",
  [
    ["b", W.i32],
    ["n", W.vec3f]
  ],
  W.f32,
  function* (other: I, node: V3) {
    yield* W.if(isDynamic(other).not(), function* () {
      yield* W.return(0)
    })
    yield* W.return(W.dot(node, inverseInertia(other, node)))
  }
)

/** Turns body `b` by `sign` times its inverse inertia applied to `p`. */
const turnBody = W.fn(
  "turnBody",
  [
    ["b", W.i32],
    ["p", W.vec3f],
    ["sign", W.f32]
  ],
  W.nothing,
  function* (other: I, part: V3, sign: F) {
    yield* W.assign(body(other).orientation, spin(body(other).orientation, inverseInertia(other, part).mul(sign)))
  }
)

/**
 * Moves body `b1`'s point at offset `r1` along `correction`, and body
 * `b2`'s at `r2` against it, shared by their generalised inverse masses.
 */
const applyPositional = W.fn(
  "applyPositional",
  [
    ["b1", W.i32],
    ["r1", W.vec3f],
    ["b2", W.i32],
    ["r2", W.vec3f],
    ["correction", W.vec3f],
    ["compliance", W.f32]
  ],
  W.nothing,
  function* (b1: I, r1: V3, b2: I, r2: V3, correction: V3, compliance: F) {
    const firstExpr = yield* W.let("c", W.length(correction))
    yield* W.if(firstExpr.lt(1e-9), function* () {
      yield* W.return()
    })
    const secondExpr = yield* W.let("n", correction.div(firstExpr))
    const thirdExpr = yield* W.let("w", linearWeight(b1, r1, secondExpr).add(linearWeight(b2, r2, secondExpr)))
    yield* W.if(thirdExpr.le(0), function* () {
      yield* W.return()
    })
    const fourthExpr = yield* W.let("p", secondExpr.mul(firstExpr.div(thirdExpr.add(compliance))))
    yield* W.if(isDynamic(b1), function* () {
      yield* W.compound(body(b1).position, "+=", fourthExpr.mul(collider(b1).inverseMass))
      yield* turnBody(b1, W.cross(r1, fourthExpr), 1)
    })
    yield* W.if(isDynamic(b2), function* () {
      yield* W.compound(body(b2).position, "-=", fourthExpr.mul(collider(b2).inverseMass))
      yield* turnBody(b2, W.cross(r2, fourthExpr), -1)
    })
  }
)

/** Turns body `b1` by the rotation vector `correction` and `b2` the other way, shared by their inertia. */
const applyAngular = W.fn(
  "applyAngular",
  [
    ["b1", W.i32],
    ["b2", W.i32],
    ["correction", W.vec3f],
    ["compliance", W.f32]
  ],
  W.nothing,
  function* (b1: I, b2: I, correction: V3, compliance: F) {
    const firstExpr = yield* W.let("c", W.length(correction))
    yield* W.if(firstExpr.lt(1e-9), function* () {
      yield* W.return()
    })
    const secondExpr = yield* W.let("n", correction.div(firstExpr))
    const thirdExpr = yield* W.let("w", angularWeight(b1, secondExpr).add(angularWeight(b2, secondExpr)))
    yield* W.if(thirdExpr.le(0), function* () {
      yield* W.return()
    })
    const fourthExpr = yield* W.let("p", secondExpr.mul(firstExpr.div(thirdExpr.add(compliance))))
    yield* W.if(isDynamic(b1), function* () {
      yield* turnBody(b1, fourthExpr, 1)
    })
    yield* W.if(isDynamic(b2), function* () {
      yield* turnBody(b2, fourthExpr, -1)
    })
  }
)

/** A muscle's compliance over one substep `h`, given the two bodies' weight `w`. */
const muscleCompliance = W.fn(
  "muscleCompliance",
  [
    ["omega", W.f32],
    ["load", W.f32],
    ["h", W.f32],
    ["w", W.f32]
  ],
  W.f32,
  function* (omega: F, load: F, h: F, writer: F) {
    const expr = yield* W.let("k", omega.mul(omega).mul(h).mul(h))
    yield* W.if(load.ge(0), function* () {
      yield* W.return(W.f32(1).div(load.mul(expr)))
    })
    const fraction = yield* W.let("fraction", expr.div(expr.add(1)))
    yield* W.return(writer.mul(W.f32(1).sub(fraction)).div(fraction))
  }
)

/** A point given in body `b`'s frame, as an offset from its centre in world axes (a world point for −1). */
const anchorOffset = W.fn(
  "anchorOffset",
  [
    ["b", W.i32],
    ["local", W.vec3f]
  ],
  W.vec3f,
  function* (other: I, local: V3) {
    yield* W.if(other.lt(0), function* () {
      yield* W.return(local)
    })
    yield* W.return(rotate(body(other).orientation, local))
  }
)

const centre = W.fn("centre", [["b", W.i32]], W.vec3f, function* (other: I) {
  yield* W.if(other.lt(0), function* () {
    yield* W.return(W.vec3f(0))
  })
  yield* W.return(body(other).position)
})

/** Pulls two anchors together, or towards `length` apart with compliance. */
const solveAnchors = W.fn(
  "solveAnchors",
  [
    ["b1", W.i32],
    ["local1", W.vec3f],
    ["b2", W.i32],
    ["local2", W.vec3f],
    ["rest", W.f32],
    ["compliance", W.f32]
  ],
  W.nothing,
  function* (b1: I, local1: V3, b2: I, local2: V3, rest: F, compliance: F) {
    const r1 = yield* W.let("r1", anchorOffset(b1, local1))
    const r2 = yield* W.let("r2", anchorOffset(b2, local2))
    const gap = yield* W.var("gap", centre(b2).add(r2).sub(centre(b1).add(r1)))
    yield* W.if(rest.gt(0), function* () {
      const apart = yield* W.let("apart", W.length(gap))
      yield* W.if(apart.lt(1e-12), function* () {
        yield* W.return()
      })
      yield* W.assign(gap, gap.mul(apart.sub(rest).div(apart)))
    })
    yield* applyPositional(b1, r1, b2, r2, gap, compliance)
  }
)

const solveMuscle = W.fn(
  "solveMuscle",
  [
    ["j", W.u32],
    ["h", W.f32]
  ],
  W.nothing,
  function* (expr, h: F) {
    const joint = io.$.joints.at(expr).$
    const firstExpr = yield* W.let("p", joint.parent)
    const secondExpr = yield* W.let("c", joint.child)
    const want = yield* W.let("want", multiply(body(firstExpr).orientation, joint.aim))
    const error = yield* W.let("error", rotationVector(multiply(want, conj(body(secondExpr).orientation))))
    const thirdExpr = yield* W.let("e", W.length(error))
    yield* W.if(thirdExpr.le(1e-9), function* () {
      yield* W.return()
    })
    const fourthExpr = yield* W.let("n", error.div(thirdExpr))
    const fifthExpr = yield* W.let("w", angularWeight(firstExpr, fourthExpr).add(angularWeight(secondExpr, fourthExpr)))
    yield* applyAngular(firstExpr, secondExpr, error.neg(), muscleCompliance(joint.omega, joint.load, h, fifthExpr))
  }
)

const relativeRotation = (part: I, current: I) =>
  rotationVector(multiply(conj(body(part).orientation), body(current).orientation))

const solveHinge = W.fn("solveHinge", [["j", W.u32]], W.nothing, function* (expr) {
  const joint = io.$.joints.at(expr).$
  const firstExpr = yield* W.let("p", joint.parent)
  const secondExpr = yield* W.let("c", joint.child)
  const axis = yield* W.let("axis", joint.axis)
  // Align the child's hinge axis with the parent's.
  yield* applyAngular(
    firstExpr,
    secondExpr,
    W.cross(rotate(body(firstExpr).orientation, axis), rotate(body(secondExpr).orientation, axis)),
    0
  )
  // The angle about the hinge, from rest, held within its range.
  const angle = yield* W.let("angle", W.dot(relativeRotation(firstExpr, secondExpr), axis))
  const clamped = yield* W.let("clamped", W.min(joint.limitMax, W.max(joint.limitMin, angle)))
  yield* W.if(clamped.eq(angle), function* () {
    yield* W.return()
  })
  yield* applyAngular(firstExpr, secondExpr, rotate(body(firstExpr).orientation, axis).mul(angle.sub(clamped)), 0)
})

const solveCone = W.fn("solveCone", [["j", W.u32]], W.nothing, function* (expr) {
  const joint = io.$.joints.at(expr).$
  const firstExpr = yield* W.let("p", joint.parent)
  const secondExpr = yield* W.let("c", joint.child)
  const thirdExpr = yield* W.let("r", relativeRotation(firstExpr, secondExpr))
  const angle = yield* W.let("angle", W.length(thirdExpr))
  yield* W.if(angle.le(joint.limitMax), function* () {
    yield* W.return()
  })
  yield* applyAngular(
    firstExpr,
    secondExpr,
    rotate(body(firstExpr).orientation, thirdExpr).mul(angle.sub(joint.limitMax).div(angle)),
    0
  )
})

const solveJoint = W.fn(
  "solveJoint",
  [
    ["j", W.u32],
    ["h", W.f32]
  ],
  W.nothing,
  function* (expr, h: F) {
    const joint = io.$.joints.at(expr).$
    yield* W.if(joint.omega.gt(0), function* () {
      yield* solveMuscle(expr, h)
    })
    yield* W.if(
      joint.kind.eq(1),
      function* () {
        yield* solveHinge(expr)
      },
      function* () {
        yield* W.if(joint.kind.eq(2), function* () {
          yield* solveCone(expr)
        })
      }
    )
    yield* solveAnchors(joint.parent, joint.inParent, joint.child, joint.inChild, 0, 0)
  }
)

const solveDrive = W.fn(
  "solveDrive",
  [
    ["d", W.u32],
    ["h", W.f32]
  ],
  W.nothing,
  function* (expr, h: F) {
    const drive = io.$.drives.at(expr).$
    yield* W.if(drive.omega.le(0), function* () {
      yield* W.return()
    })
    const letResult = yield* W.let("b", drive.body)
    const w2 = yield* W.let("w2", drive.omega.mul(drive.omega).mul(h).mul(h))
    yield* applyPositional(
      letResult,
      W.vec3f(0),
      -1,
      W.vec3f(0),
      drive.position.sub(body(letResult).position),
      W.f32(1).div(drive.mass.mul(w2))
    )
    yield* applyAngular(
      letResult,
      -1,
      rotationVector(multiply(drive.orientation, conj(body(letResult).orientation))),
      W.f32(1).div(drive.inertia.mul(w2))
    )
  }
)

/** Body `b`'s rotation over this substep, zero for −1 or a static body. */
const turned = W.fn("turned", [["b", W.i32]], W.vec3f, function* (other: I) {
  yield* W.if(isDynamic(other).not(), function* () {
    yield* W.return(W.vec3f(0))
  })
  yield* W.return(rotationVector(multiply(body(other).orientation, conj(body(other).previousOrientation))))
})

/** Undoes up to `friction · depth` of the tangential part of displacement `d` across normal `n`. */
const slide = W.fn(
  "slide",
  [
    ["b1", W.i32],
    ["r1", W.vec3f],
    ["b2", W.i32],
    ["r2", W.vec3f],
    ["depth", W.f32],
    ["d", W.vec3f],
    ["n", W.vec3f]
  ],
  W.nothing,
  function* (b1: I, r1: V3, b2: I, r2: V3, depth: F, data: V3, node: V3) {
    const firstExpr = yield* W.let("t", data.sub(node.mul(W.dot(node, data))))
    const slip = yield* W.let("slip", W.length(firstExpr))
    yield* W.if(slip.lt(1e-9), function* () {
      yield* W.return()
    })
    const secondExpr = yield* W.let("k", W.min(W.f32(1), friction.mul(depth).div(slip)).neg())
    yield* applyPositional(b1, r1, b2, r2, firstExpr.mul(secondExpr), 0)
  }
)

/** Rolling resistance: undoes some of the bodies' relative turn this substep about axes in the contact plane. */
const roll = W.fn(
  "roll",
  [
    ["b1", W.i32],
    ["b2", W.i32],
    ["depth", W.f32],
    ["radius", W.f32],
    ["n", W.vec3f]
  ],
  W.nothing,
  function* (b1: I, b2: I, depth: F, radius: F, node: V3) {
    yield* W.if(rollingFriction.le(0), function* () {
      yield* W.return()
    })
    const firstExpr = yield* W.let("d", turned(b1).sub(turned(b2)))
    const secondExpr = yield* W.let("t", firstExpr.sub(node.mul(W.dot(node, firstExpr))))
    const angle = yield* W.let("angle", W.length(secondExpr))
    yield* W.if(angle.lt(1e-12), function* () {
      yield* W.return()
    })
    const thirdExpr = yield* W.let("k", W.min(W.f32(1), rollingFriction.mul(depth).div(radius.mul(angle))).neg())
    yield* applyAngular(b1, b2, secondExpr.mul(thirdExpr), 0)
  }
)

/** One end of body `b` (`end`, in its frame) against the ground plane. */
const solveGround = W.fn(
  "solveGround",
  [
    ["ground", W.vec4f],
    ["b", W.i32],
    ["end", W.vec3f]
  ],
  W.nothing,
  function* (ground: Q, other: I, end: V3) {
    const expr = yield* W.let("n", ground.xyz)
    const radius = yield* W.let("radius", collider(other).radius)
    const reach = yield* W.let("reach", rotate(body(other).orientation, end))
    const depth = yield* W.let("depth", radius.sub(W.dot(expr, body(other).position.add(reach)).add(ground.w)))
    yield* W.if(depth.le(0), function* () {
      yield* W.return()
    })
    yield* applyPositional(other, reach, -1, W.vec3f(0), expr.mul(depth), 0)
    // Static friction: undo the contact point's slide along the ground.
    const was = yield* W.let("was", body(other).previousPosition.add(rotate(body(other).previousOrientation, end)))
    const now = yield* W.let("now", rotate(body(other).orientation, end))
    yield* slide(other, now, -1, W.vec3f(0), depth, body(other).position.add(now).sub(was), expr)
    yield* roll(other, -1, depth, radius, expr)
  }
)

const dampJoint = W.fn(
  "dampJoint",
  [
    ["j", W.u32],
    ["h", W.f32]
  ],
  W.nothing,
  function* (expr, h: F) {
    const joint = io.$.joints.at(expr).$
    yield* W.if(joint.omega.le(0).or(joint.zeta.le(0)), function* () {
      yield* W.return()
    })
    const firstExpr = yield* W.let("p", joint.parent)
    const secondExpr = yield* W.let("c", joint.child)
    const relative = yield* W.let("relative", body(secondExpr).angularVelocity.sub(body(firstExpr).angularVelocity))
    const rate = yield* W.let("rate", W.length(relative))
    yield* W.if(rate.lt(1e-9), function* () {
      yield* W.return()
    })
    const thirdExpr = yield* W.let("n", relative.div(rate))
    const weights = yield* W.let(
      "weights",
      angularWeight(firstExpr, thirdExpr).add(angularWeight(secondExpr, thirdExpr))
    )
    const load = yield* W.let("load", W.select(W.f32(1).div(weights), joint.load, joint.load.ge(0)))
    const ch = yield* W.let("ch", joint.zeta.mul(2).mul(joint.omega).mul(load).mul(h))
    const impulse = yield* W.let("impulse", thirdExpr.mul(rate.mul(ch).div(weights.mul(ch).add(1))))
    yield* W.if(isDynamic(firstExpr), function* () {
      yield* W.compound(body(firstExpr).angularVelocity, "+=", inverseInertia(firstExpr, impulse))
    })
    yield* W.if(isDynamic(secondExpr), function* () {
      yield* W.compound(body(secondExpr).angularVelocity, "-=", inverseInertia(secondExpr, impulse))
    })
  }
)

const dampDrive = W.fn(
  "dampDrive",
  [
    ["d", W.u32],
    ["h", W.f32]
  ],
  W.nothing,
  function* (expr, h: F) {
    const drive = io.$.drives.at(expr).$
    yield* W.if(drive.omega.le(0).or(drive.zeta.le(0)), function* () {
      yield* W.return()
    })
    const firstExpr = yield* W.let("b", drive.body)
    const secondExpr = yield* W.let("c", drive.zeta.mul(2).mul(drive.omega).mul(h))
    yield* W.compound(body(firstExpr).velocity, "*=", W.f32(1).div(secondExpr.mul(drive.massRatio).add(1)))
    yield* W.compound(body(firstExpr).angularVelocity, "*=", W.f32(1).div(secondExpr.mul(drive.inertiaRatio).add(1)))
  }
)

/** One substep of world `w`, in effect-physics's order. */
const substep = W.fn(
  "substep",
  [
    ["w", W.u32],
    ["h", W.f32]
  ],
  W.nothing,
  function* (expr, h: F) {
    const world = io.$.worlds.at(expr).$
    const first = yield* W.let("first", W.i32(world.bodyStart))
    const last = yield* W.let("last", first.add(W.i32(world.bodyCount)))
    yield* W.for("b", first, last, function* (other) {
      yield* W.if(isDynamic(other), function* () {
        yield* W.assign(body(other).previousPosition, body(other).position)
        yield* W.compound(body(other).velocity, "+=", world.gravity.mul(h))
        yield* W.compound(body(other).position, "+=", body(other).velocity.mul(h))
        yield* W.assign(body(other).previousOrientation, body(other).orientation)
        yield* W.assign(body(other).orientation, spin(body(other).orientation, body(other).angularVelocity.mul(h)))
      })
    })
    const jointEnd = yield* W.let("jointEnd", world.jointStart.add(world.jointCount))
    yield* W.for("j", world.jointStart, jointEnd, function* (other) {
      yield* solveJoint(other, h)
    })
    yield* W.for("d", world.distanceStart, world.distanceStart.add(world.distanceCount), function* (data) {
      const distance = io.$.distances.at(data).$
      yield* solveAnchors(
        distance.a,
        distance.pointA,
        distance.b,
        distance.pointB,
        distance.length,
        distance.compliance.div(h.mul(h))
      )
    })
    const driveEnd = yield* W.let("driveEnd", world.driveStart.add(world.driveCount))
    yield* W.for("d", world.driveStart, driveEnd, function* (data) {
      yield* solveDrive(data, h)
    })
    yield* W.if(world.hasGround.ne(0), function* () {
      yield* W.for("iteration", 0, world.contactIterations, function* () {
        yield* W.for("b", first, last, function* (other) {
          yield* W.if(isDynamic(other), function* () {
            yield* solveGround(world.ground, other, collider(other).endA)
            yield* solveGround(world.ground, other, collider(other).endB)
          })
        })
      })
    })
    yield* W.for("b", first, last, function* (other) {
      yield* W.if(isDynamic(other), function* () {
        const letResult = yield* W.let("k", W.f32(1).div(h))
        yield* W.assign(body(other).velocity, body(other).position.sub(body(other).previousPosition).mul(letResult))
        yield* W.assign(
          body(other).angularVelocity,
          rotationVector(multiply(body(other).orientation, conj(body(other).previousOrientation))).mul(letResult)
        )
      })
    })
    yield* W.for("j", world.jointStart, jointEnd, function* (other) {
      yield* dampJoint(other, h)
    })
    yield* W.for("d", world.driveStart, driveEnd, function* (data) {
      yield* dampDrive(data, h)
    })
  }
)

/**
 * Steps each world `substeps` substeps of `h` seconds.
 *
 * @category kernels
 * @since 0.0.1
 */
export const kernel = W.compute(
  "xpbdStep",
  { workgroupSize, builtins: { gid: "global_invocation_id", groups: "num_workgroups" } },
  function* ({ gid, groups }) {
    const { params, worlds } = io.$
    const expr = yield* W.let("w", gid.y.mul(groups.x.mul(workgroupSize)).add(gid.x))
    yield* W.if(expr.lt(params.$.worlds), function* () {
      yield* W.assign(friction, worlds.at(expr).$.friction)
      yield* W.assign(rollingFriction, worlds.at(expr).$.rollingFriction)
      yield* W.for("n", 0, params.$.substeps, function* () {
        yield* substep(expr, params.$.h)
      })
    })
  }
)

/**
 * The workgroups for `worlds` worlds.
 *
 * @category planning
 * @since 0.0.1
 */
export const workgroups = (worlds: number): readonly [number, number, number] => {
  const groups = Math.ceil(worlds / workgroupSize)
  const smallest = Math.min(groups, 65535)
  return groups === 0 ? [0, 0, 0] : [smallest, Math.ceil(groups / smallest), 1]
}

// ---------------------------------------------------------------- packing

type Numbers = ArrayLike<number>

/**
 * The parts of effect-physics's `Xpbd.World` that `pack` and `unpack` read
 * and write, structurally, so this package doesn't depend on effect-physics.
 *
 * @category models
 * @since 0.0.1
 */
export interface WorldLike {
  readonly count: number
  readonly position: Float64Array
  readonly orientation: Float64Array
  readonly velocity: Float64Array
  readonly angularVelocity: Float64Array
  readonly previousPosition: Float64Array
  readonly previousOrientation: Float64Array
  readonly mass: Float64Array
  readonly inertia: Float64Array
  readonly ends: Float64Array
  readonly radius: Float64Array
  readonly joints: ReadonlyArray<{
    readonly parent: number
    readonly child: number
    readonly inParent: Numbers
    readonly inChild: Numbers
    readonly hinge?: { readonly axis: Numbers; readonly min: number; readonly max: number }
    readonly cone?: number
    readonly target: Numbers
    readonly muscle: { readonly omega: number; readonly zeta: number; readonly load?: number }
  }>
  readonly drives: ReadonlyArray<{
    readonly body: number
    readonly position: Numbers
    readonly orientation: Numbers
    readonly muscle: { readonly omega: number; readonly zeta: number }
    readonly mass?: number
    readonly inertia?: number
  }>
  readonly distances: ReadonlyArray<{
    readonly a: number
    readonly b: number
    readonly pointA: Numbers
    readonly pointB: Numbers
    readonly length: number
    readonly compliance: number
  }>
  readonly gravity: Numbers
  readonly ground: Option.Option<Numbers>
  readonly friction: number
  readonly collisions: boolean
  readonly contactIterations: number
  readonly rollingFriction: number
}

/**
 * The packed arrays for a batch of worlds, laid out as the kernel's
 * bindings: write each to the buffer of the same name.
 *
 * @category models
 * @since 0.0.1
 */
export interface Packed {
  readonly bodies: ArrayBuffer
  readonly colliders: ArrayBuffer
  readonly joints: ArrayBuffer
  readonly distances: ArrayBuffer
  readonly drives: ArrayBuffer
  readonly worlds: ArrayBuffer
  /** The worlds, for `Params.worlds`. */
  readonly count: number
}

type Field = number | Numbers

const strideOf = (type: W.WType): number => Option.getOrElse(W.layout(type).size, () => 0)

/** A struct's members written into `view` at `base`, by its layout. */
const writeStruct = (view: DataView, type: W.WType, base: number, values: Readonly<Record<string, Field>>): void => {
  for (const member of W.layout(type).members ?? []) {
    const value = values[member.name]
    if (value === undefined) continue
    const parts = Predicate.isNumber(value) ? [value] : Array.from(value)
    const scalar = member.type.kind === "scalar" || member.type.kind === "vec" ? member.type.scalar : "f32"
    parts.forEach((part, index) => {
      const at = base + member.offset + 4 * index
      if (scalar === "i32") view.setInt32(at, part, true)
      else if (scalar === "u32") view.setUint32(at, part, true)
      else view.setFloat32(at, part, true)
    })
  }
}

const vec = (array: Float64Array, index: number, count: number) => array.subarray(count * index, count * index + count)

/** Static bodies (infinite mass) have zero inverse mass and inertia. */
const inverse = (xValue: number) => (Number.isFinite(xValue) ? 1 / xValue : 0)

const totals = (worlds: ReadonlyArray<WorldLike>) =>
  worlds.reduce(
    (accumulated, world) => ({
      bodies: accumulated.bodies + world.count,
      joints: accumulated.joints + world.joints.length,
      distances: accumulated.distances + world.distances.length,
      drives: accumulated.drives + world.drives.length
    }),
    { bodies: 0, joints: 0, distances: 0, drives: 0 }
  )

// A binding can't be empty.
const buffer = (type: W.WType, count: number) => new DataView(new ArrayBuffer(Math.max(1, count) * strideOf(type)))

const writeBodies = (view: DataView, colliders: DataView, world: WorldLike, start: number) => {
  for (let index = 0; index < world.count; index++) {
    writeStruct(view, Body, (start + index) * strideOf(Body), {
      position: vec(world.position, index, 3),
      orientation: vec(world.orientation, index, 4),
      velocity: vec(world.velocity, index, 3),
      angularVelocity: vec(world.angularVelocity, index, 3),
      previousPosition: vec(world.previousPosition, index, 3),
      previousOrientation: vec(world.previousOrientation, index, 4)
    })
    writeStruct(colliders, Collider, (start + index) * strideOf(Collider), {
      inverseInertia: Array.from(vec(world.inertia, index, 3), inverse),
      inverseMass: inverse(world.mass[index] ?? Infinity),
      endA: world.ends.subarray(6 * index, 6 * index + 3),
      radius: world.radius[index] ?? 0,
      endB: world.ends.subarray(6 * index + 3, 6 * index + 6)
    })
  }
}

const meanInertia = (world: WorldLike, bound: number) =>
  ((world.inertia[3 * bound] ?? 0) + (world.inertia[3 * bound + 1] ?? 0) + (world.inertia[3 * bound + 2] ?? 0)) / 3

const writeConstraints = (
  views: { readonly joints: DataView; readonly distances: DataView; readonly drives: DataView },
  world: WorldLike,
  start: { readonly body: number; readonly joint: number; readonly distance: number; readonly drive: number }
) => {
  const global = (bound: number) => (bound < 0 ? -1 : start.body + bound)
  world.joints.forEach((joint, index) =>
    writeStruct(views.joints, Joint, (start.joint + index) * strideOf(Joint), {
      parent: global(joint.parent),
      child: global(joint.child),
      kind: joint.hinge !== undefined ? 1 : joint.cone !== undefined ? 2 : 0,
      omega: joint.muscle.omega,
      inParent: joint.inParent,
      limitMin: joint.hinge?.min ?? 0,
      inChild: joint.inChild,
      limitMax: joint.hinge?.max ?? joint.cone ?? 0,
      axis: joint.hinge?.axis ?? [0, 0, 0],
      zeta: joint.muscle.zeta,
      aim: joint.target,
      load: joint.muscle.load ?? -1
    })
  )
  world.distances.forEach((distance, index) =>
    writeStruct(views.distances, Distance, (start.distance + index) * strideOf(Distance), {
      a: global(distance.a),
      b: global(distance.b),
      length: distance.length,
      compliance: distance.compliance,
      pointA: distance.pointA,
      pointB: distance.pointB
    })
  )
  world.drives.forEach((drive, index) => {
    const own = world.mass[drive.body] ?? 1
    const ownInertia = meanInertia(world, drive.body)
    const mass = drive.mass ?? own
    const inertia = drive.inertia ?? ownInertia
    writeStruct(views.drives, Drive, (start.drive + index) * strideOf(Drive), {
      body: global(drive.body),
      omega: drive.muscle.omega,
      zeta: drive.muscle.zeta,
      mass,
      position: drive.position,
      inertia,
      orientation: drive.orientation,
      massRatio: mass / own,
      inertiaRatio: inertia / ownInertia
    })
  })
}

/**
 * Packs a batch of worlds for the kernel. A world with collisions between
 * bodies turned on is refused, since the kernel doesn't solve them.
 *
 * @category packing
 * @since 0.0.1
 */
export const pack = (worlds: ReadonlyArray<WorldLike>): Packed => {
  if (worlds.some((world) => world.collisions)) {
    throw new RangeError("Xpbd.pack: the GPU step doesn't solve collisions between bodies")
  }
  const total = totals(worlds)
  const views = {
    bodies: buffer(Body, total.bodies),
    colliders: buffer(Collider, total.bodies),
    joints: buffer(Joint, total.joints),
    distances: buffer(Distance, total.distances),
    drives: buffer(Drive, total.drives),
    worlds: buffer(World, worlds.length)
  }
  worlds.reduce(
    (start, world, index) => {
      writeBodies(views.bodies, views.colliders, world, start.body)
      writeConstraints(views, world, start)
      const ground = Option.getOrUndefined(world.ground)
      writeStruct(views.worlds, World, index * strideOf(World), {
        bodyStart: start.body,
        bodyCount: world.count,
        jointStart: start.joint,
        jointCount: world.joints.length,
        distanceStart: start.distance,
        distanceCount: world.distances.length,
        driveStart: start.drive,
        driveCount: world.drives.length,
        gravity: world.gravity,
        friction: world.friction,
        ground: ground ?? [0, 1, 0, 0],
        hasGround: ground === undefined ? 0 : 1,
        contactIterations: world.contactIterations,
        rollingFriction: world.rollingFriction
      })
      return {
        body: start.body + world.count,
        joint: start.joint + world.joints.length,
        distance: start.distance + world.distances.length,
        drive: start.drive + world.drives.length
      }
    },
    { body: 0, joint: 0, distance: 0, drive: 0 }
  )
  return {
    bodies: views.bodies.buffer,
    colliders: views.colliders.buffer,
    joints: views.joints.buffer,
    distances: views.distances.buffer,
    drives: views.drives.buffer,
    worlds: views.worlds.buffer,
    count: worlds.length
  }
}

const readInto = (view: DataView, at: number, out: Float64Array, offset: number, count: number) => {
  for (let position = 0; position < count; position++) out[offset + position] = view.getFloat32(at + 4 * position, true)
}

/**
 * Writes the stepped bodies (as read back from the `bodies` buffer) into
 * the worlds they were packed from, in the same order.
 *
 * @category packing
 * @since 0.0.1
 */
export const unpack = (bodies: ArrayBuffer, worlds: ReadonlyArray<WorldLike>): void => {
  const view = new DataView(bodies)
  const stride = strideOf(Body)
  const offsets = Record.fromEntries(
    (W.layout(Body).members ?? []).map((memberLayout) => [memberLayout.name, memberLayout.offset])
  )
  const fields = [
    ["position", 3],
    ["orientation", 4],
    ["velocity", 3],
    ["angularVelocity", 3],
    ["previousPosition", 3],
    ["previousOrientation", 4]
  ] as const
  worlds.reduce((start, world) => {
    for (let index = 0; index < world.count; index++)
      for (const [name, count] of fields)
        readInto(view, (start + index) * stride + (offsets[name] ?? 0), world[name], count * index, count)
    return start + world.count
  }, 0)
}
