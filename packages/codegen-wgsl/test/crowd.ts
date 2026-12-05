// slop-cricket's crowd animation pass, ported to the builder: each person's
// state and pose, worked out once per frame. The joint positions are
// stand-ins; the shape of the shader is what matters here.
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"
import * as Effect from "effect/Effect"

const CENTRE_Z = -10.06
const FADES = 8

const CrowdFrame = W.struct("CrowdFrame", {
  viewProj: W.mat4x4f,
  view: W.mat4x4f,
  eye: W.vec3f,
  time: W.f32,
  cheer: W.vec2f,
  stand: W.vec2f,
  groan: W.vec2f,
  clap: W.vec2f,
  wave: W.vec2f,
  catchSad: W.f32,
  hush: W.f32,
  catchAt: W.vec4f,
  fades: W.array(W.vec4f, FADES)
})

const Person = W.struct("Person", {
  place: W.vec4f,
  about: W.vec4f,
  shirt: W.vec4f,
  skin: W.vec4f,
  pants: W.vec4f,
  seat: W.vec4f
})

const State = W.struct("State", {
  stand: W.f32,
  raise: W.f32,
  clap: W.f32,
  groan: W.f32,
  jump: W.f32,
  sway: W.f32
})

const Pose = W.struct("Pose", {
  hips: W.vec3f,
  jump: W.f32,
  thigh: W.vec2f,
  shoulderX: W.vec2f,
  shoulderZ: W.vec2f,
  elbow: W.vec2f,
  yaw: W.vec2f,
  size: W.vec2f,
  hat: W.vec3f,
  hair: W.vec3f
})

const animation = W.group(0, {
  frame: W.uniform(CrowdFrame),
  people: W.storage(W.array(Person)),
  states: W.storage(W.array(State), "read_write"),
  poses: W.storage(W.array(Pose), "read_write")
})

type F = W.Expr<typeof W.f32>

const KNEE = W.constant("KNEE", W.vec3f(0, 0.5, 0.05))
const HIP = W.constant("HIP", W.vec3f(0, 0.95, 0))

const one = W.f32(1)
const HALF_PI = Math.PI / 2

/** GLSL's mod: the remainder taking the sign of `b`. */
const fmod = W.fn(
  "fmod",
  [
    ["a", W.f32],
    ["b", W.f32]
  ],
  W.f32,
  (a, b) => a.sub(b.mul(W.floor(a.div(b))))
)

const rotX = W.fn(
  "rotX",
  [
    ["v", W.vec3f],
    ["a", W.f32]
  ],
  W.vec3f,
  function* (v, a) {
    const c = yield* W.let("c", W.cos(a))
    const s = yield* W.let("s", W.sin(a))
    return W.vec3f(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c)))
  }
)

const cosSin = (a: F) => W.vec2f(W.cos(a), W.sin(a))

const stateOf = W.fn("stateOf", [["p", Person]], State, function* (p) {
  const f = animation.$.frame.$
  const side = yield* W.let("side", p.$.about.y)
  const phase = yield* W.let("phase", p.$.about.z)
  const keen = yield* W.let("keen", p.$.about.w)
  const t = yield* W.let("t", f.time)
  const settle = yield* W.let("settle", one.sub(f.hush.mul(0.85)))
  const sway = yield* W.let(
    "sway",
    W.sin(t.mul(0.6).add(phase.mul(40)))
      .mul(0.018)
      .mul(settle)
  )
  // The Mexican wave: a crest about nine metres wide running round the ground.
  const r = yield* W.let("r", W.length(W.vec2f(p.$.place.x, p.$.place.z.sub(CENTRE_Z))))
  const d = yield* W.let("d", fmod(p.$.about.x.sub(f.wave.x).add(540), 360).sub(180))
  const metres = yield* W.let("metres", d.mul(Math.PI / 180).mul(r))
  const wave = yield* W.let("wave", f.wave.y.mul(W.exp(metres.mul(metres).div(-50))).mul(W.step(0.12, keen)))
  const near = yield* W.let("near", one.sub(W.smoothstep(1.2, 9, W.length(p.$.place.xyz.sub(f.catchAt.xyz)))))
  const joy = yield* W.let("joy", f.catchAt.w.mul(near))
  const sad = yield* W.let("sad", f.catchSad.mul(near))
  const s = yield* W.let("s", W.mix(f.stand.x, f.stand.y, side))
  const c = yield* W.let("c", W.mix(f.cheer.x, f.cheer.y, side))
  const stand = yield* W.let(
    "stand",
    W.max(W.max(W.smoothstep(one.sub(s), W.f32(1.15).sub(s), keen), wave), W.max(joy, sad.mul(0.7)))
  )
  const raise = yield* W.let(
    "raise",
    W.max(W.max(W.smoothstep(one.sub(c), W.f32(1.2).sub(c), keen.mul(0.85).add(phase.mul(0.15))), wave), joy)
  )
  const clap = yield* W.let("clap", W.mix(f.clap.x, f.clap.y, side).mul(W.step(0.2, keen)).mul(one.sub(raise)))
  const groan = yield* W.let(
    "groan",
    W.max(W.mix(f.groan.x, f.groan.y, side).mul(W.smoothstep(0.15, 0.45, keen)), sad).mul(one.sub(raise))
  )
  const bounce = yield* W.let("bounce", W.sin(t.mul(9).add(phase.mul(40))))
  const jump = yield* W.let("jump", stand.mul(W.max(c, joy)).mul(bounce).mul(bounce).mul(0.11))
  // People drawn on their own as full figures are folded away (seat.w carries 2).
  const hide = yield* W.let("hide", W.step(1.5, p.$.seat.w))
  return State.make({ stand: stand.mul(one.sub(hide)), raise, clap, groan, jump: jump.sub(hide.mul(50)), sway })
})

const Build = W.struct("Build", { h: W.f32, w: W.f32, turn: W.f32 })

const buildOf = W.fn("buildOf", [["phase", W.f32]], Build, function* (phase) {
  const child = yield* W.let("child", W.fract(phase.mul(17.93)).lt(0.07))
  const h = yield* W.let("h", W.select(W.f32(0.93).add(W.fract(phase.mul(13.7)).mul(0.14)), 0.72, child))
  const w = yield* W.let("w", W.select(W.f32(0.9).add(W.fract(phase.mul(5.31)).mul(0.26)), 0.75, child))
  return Build.make({ h, w, turn: W.fract(phase.mul(3.17)).sub(0.5).mul(0.4) })
})

const hatColourOf = W.fn("hatColourOf", [["p", Person]], W.vec3f, function* (p) {
  const k = yield* W.let("k", W.fract(p.$.about.z.mul(7.31)))
  yield* Effect.forEach(
    [
      [0.3, W.vec3f(0.86, 0.85, 0.8)],
      [0.5, W.vec3f(0.55, 0.47, 0.33)],
      [0.65, W.vec3f(0.04, 0.06, 0.13)]
    ] as const,
    ([below, colour]) =>
      W.if(k.lt(below), function* () {
        yield* W.return(colour)
      }),
    { concurrency: 1 }
  )
  return p.$.shirt.xyz.mul(0.85)
})

const hairOf = (shade: F) =>
  W.select(W.vec3f(shade.mul(0.62), shade.mul(0.45), shade.mul(0.3)), W.vec3f(shade.mul(0.75)), shade.gt(0.82))

type StateFields = W.Expr<typeof State>["$"]

function* armAngles(st: StateFields, phase: F, time: F) {
  const clapBeat = yield* W.let("clapBeat", W.sin(time.mul(15).add(phase.mul(30))).mul(0.14))
  const pump = yield* W.let("pump", W.sin(time.mul(7).add(phase.mul(25))).mul(0.18))
  const shoulderX = yield* W.let(
    "shoulderX",
    st.raise
      .mul(W.f32(-2.75).add(pump.mul(W.min(st.jump.mul(8), 1))))
      .sub(st.clap.mul(1.05))
      .sub(st.groan.mul(2.55))
  )
  const shoulderZ = yield* W.let(
    "shoulderZ",
    st.raise
      .mul(0.3)
      .sub(st.clap.mul(0.42).add(st.clap.mul(clapBeat)))
      .add(st.groan.mul(0.6))
  )
  const elbowX = yield* W.let("elbowX", st.raise.mul(1.15).add(st.clap.mul(0.25)).sub(st.groan.mul(1.25)))
  return { shoulderX, shoulderZ, elbowX }
}

const hipsOf = (a: F, sway: F) =>
  KNEE.add(rotX(HIP.sub(KNEE), a))
    .sub(HIP)
    .add(W.vec3f(sway, 0, 0))

const poseOf = W.fn(
  "poseOf",
  [
    ["p", Person],
    ["st", State]
  ],
  Pose,
  function* (p, state) {
    const st = state.$
    const arms = yield* armAngles(st, p.$.about.z, animation.$.frame.$.time)
    const a = yield* W.let("a", st.stand.mul(HALF_PI))
    const build = (yield* W.let("build", buildOf(p.$.about.z))).$
    const yaw = yield* W.let("yaw", p.$.place.w.add(build.turn.mul(one.sub(st.stand))))
    return Pose.make({
      hips: hipsOf(a, st.sway),
      jump: st.jump,
      thigh: cosSin(a),
      shoulderX: cosSin(arms.shoulderX),
      shoulderZ: cosSin(arms.shoulderZ),
      elbow: cosSin(arms.elbowX),
      yaw: cosSin(yaw),
      size: W.vec2f(build.w, build.h),
      hat: hatColourOf(p),
      hair: hairOf(p.$.pants.w)
    })
  }
)

export const animate = W.compute(
  "animate",
  { workgroupSize: 64, builtins: { gid: "global_invocation_id" } },
  function* ({ gid }) {
    const { people, poses, states } = animation.$
    const id = yield* W.let("id", gid.x)
    yield* W.if(id.ge(W.arrayLength(states)), function* () {
      yield* W.return()
    })
    const me = yield* W.let("me", people.at(id))
    const st = yield* W.let("st", stateOf(me))
    yield* W.assign(states.at(id), st)
    yield* W.assign(poses.at(id), poseOf(me, st))
  }
)
