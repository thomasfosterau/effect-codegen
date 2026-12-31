import { describe, it } from "@effect/vitest"
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"
import * as Xpbd from "@thomasfosterau/effect-codegen-wgsl/Xpbd"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"

const offset = (type: W.WType, name: string) =>
  (W.layout(type).members ?? []).find((memberLayout) => memberLayout.name === name)?.offset ?? -1
const stride = (type: W.WType) => Option.getOrElse(W.layout(type).size, () => 0)

// Two bodies: a dynamic capsule and a static one, joined by a hinge, with a
// world anchor and a drive.
const world = (shift: number): Xpbd.WorldLike => ({
  count: 2,
  position: Float64Array.of(shift, 1, 2, 3, 4, 5),
  orientation: Float64Array.of(0, 0, 0, 1, 0, 0.6, 0, 0.8),
  velocity: Float64Array.of(1, 2, 3, 0, 0, 0),
  angularVelocity: Float64Array.of(0.5, 0, 0, 0, 0, 0),
  previousPosition: new Float64Array(6),
  previousOrientation: Float64Array.of(0, 0, 0, 1, 0, 0, 0, 1),
  mass: Float64Array.of(4, Infinity),
  inertia: Float64Array.of(2, 4, 8, Infinity, Infinity, Infinity),
  ends: Float64Array.of(0, -0.2, 0, 0, 0.2, 0, 0, -0.1, 0, 0, 0.1, 0),
  radius: Float64Array.of(0.1, 0.2),
  joints: [
    {
      parent: 1,
      child: 0,
      inParent: [0, -0.1, 0],
      inChild: [0, 0.2, 0],
      hinge: { axis: [1, 0, 0], min: -1, max: 1 },
      target: [0, 0, 0, 1],
      muscle: { omega: 10, zeta: 1 }
    }
  ],
  distances: [{ a: 0, b: -1, pointA: [0, 0, 0], pointB: [1, 2, 3], length: 0.5, compliance: 0 }],
  drives: [{ body: 0, position: [0, 1, 0], orientation: [0, 0, 0, 1], muscle: { omega: 8, zeta: 1 }, mass: 8 }],
  gravity: [0, -9.81, 0],
  ground: Option.some([0, 1, 0, 0]),
  friction: 0.8,
  collisions: false,
  contactIterations: 2,
  rollingFriction: 0.1
})

describe("Xpbd", () => {
  it.effect("numbers bodies across worlds and keeps the world as -1", (ctx) =>
    Effect.sync(() => {
      const packed = Xpbd.pack([world(0), world(10)])
      const joints = new DataView(packed.joints)
      const second = stride(Xpbd.Joint)
      ctx.expect(joints.getInt32(second + offset(Xpbd.Joint, "parent"), true)).toBe(3)
      ctx.expect(joints.getInt32(second + offset(Xpbd.Joint, "child"), true)).toBe(2)
      ctx.expect(joints.getUint32(second + offset(Xpbd.Joint, "kind"), true)).toBe(1)
      const distances = new DataView(packed.distances)
      ctx.expect(distances.getInt32(stride(Xpbd.Distance) + offset(Xpbd.Distance, "a"), true)).toBe(2)
      ctx.expect(distances.getInt32(stride(Xpbd.Distance) + offset(Xpbd.Distance, "b"), true)).toBe(-1)
      const worlds = new DataView(packed.worlds)
      ctx.expect(worlds.getUint32(stride(Xpbd.World) + offset(Xpbd.World, "bodyStart"), true)).toBe(2)
      ctx.expect(worlds.getUint32(stride(Xpbd.World) + offset(Xpbd.World, "jointStart"), true)).toBe(1)
      ctx.expect(packed.count).toBe(2)
    })
  )

  it.effect("gives static bodies zero inverse mass and inertia", (ctx) =>
    Effect.sync(() => {
      const colliders = new DataView(Xpbd.pack([world(0)]).colliders)
      const at = (bound: number, name: string, position = 0) =>
        colliders.getFloat32(bound * stride(Xpbd.Collider) + offset(Xpbd.Collider, name) + 4 * position, true)
      ctx.expect([at(0, "inverseMass"), at(0, "inverseInertia", 2)]).toEqual([0.25, 0.125])
      ctx.expect([at(1, "inverseMass"), at(1, "inverseInertia", 0)]).toEqual([0, 0])
    })
  )

  it.effect("resolves a drive's mass and inertia against its body's", (ctx) =>
    Effect.sync(() => {
      const drives = new DataView(Xpbd.pack([world(0)]).drives)
      const at = (name: string) => drives.getFloat32(offset(Xpbd.Drive, name), true)
      // Mean inertia (2 + 4 + 8) / 3, unchanged since the drive gives none.
      ctx.expect([at("mass"), at("massRatio"), at("inertiaRatio")]).toEqual([8, 2, 1])
      ctx.expect(at("inertia")).toBeCloseTo(14 / 3, 5)
    })
  )

  it.effect("unpacks the bodies it packed, in f32", (ctx) =>
    Effect.sync(() => {
      const source = [world(0.1), world(10)]
      const target = [world(0), world(0)]
      target.forEach((worldLike) => worldLike.position.fill(0))
      Xpbd.unpack(Xpbd.pack(source).bodies, target)
      ctx.expect(Array.from(target[0].position)).toEqual(Array.from(source[0].position, Math.fround))
      ctx.expect(Array.from(target[1].orientation)).toEqual(Array.from(source[1].orientation, Math.fround))
    })
  )

  it.effect("refuses worlds with collisions between bodies", (ctx) =>
    Effect.sync(() => {
      ctx.expect(() => Xpbd.pack([{ ...world(0), collisions: true }])).toThrow(RangeError)
    })
  )

  it.effect("dispatches one invocation per world", (ctx) =>
    Effect.sync(() => {
      ctx.expect(Xpbd.workgroups(0)).toEqual([0, 0, 0])
      ctx.expect(Xpbd.workgroups(Xpbd.workgroupSize + 1)).toEqual([2, 1, 1])
    })
  )
})
