struct State {
  stand: f32,
  raise: f32,
  clap: f32,
  groan: f32,
  jump: f32,
  sway: f32,
}

struct Person {
  place: vec4<f32>,
  about: vec4<f32>,
  shirt: vec4<f32>,
  skin: vec4<f32>,
  pants: vec4<f32>,
  seat: vec4<f32>,
}

struct CrowdFrame {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  eye: vec3<f32>,
  time: f32,
  cheer: vec2<f32>,
  stand: vec2<f32>,
  groan: vec2<f32>,
  clap: vec2<f32>,
  wave: vec2<f32>,
  catchSad: f32,
  hush: f32,
  catchAt: vec4<f32>,
  fades: array<vec4<f32>, 8>,
}

struct Pose {
  hips: vec3<f32>,
  jump: f32,
  thigh: vec2<f32>,
  shoulderX: vec2<f32>,
  shoulderZ: vec2<f32>,
  elbow: vec2<f32>,
  yaw: vec2<f32>,
  size: vec2<f32>,
  hat: vec3<f32>,
  hair: vec3<f32>,
}

struct Build {
  h: f32,
  w: f32,
  turn: f32,
}

const KNEE = vec3<f32>(0.0, 0.5, 0.05);

const HIP = vec3<f32>(0.0, 0.95, 0.0);

@group(0) @binding(0) var<uniform> frame: CrowdFrame;

@group(0) @binding(1) var<storage> people: array<Person>;

@group(0) @binding(2) var<storage, read_write> states: array<State>;

@group(0) @binding(3) var<storage, read_write> poses: array<Pose>;

fn fmod(a: f32, b: f32) -> f32 {
  return a - b * floor(a / b);
}

fn stateOf(p: Person) -> State {
  let side = p.about.y;
  let phase = p.about.z;
  let keen = p.about.w;
  let t = frame.time;
  let settle = 1.0 - frame.hush * 0.85;
  let sway = sin(t * 0.6 + phase * 40.0) * 0.018 * settle;
  let r = length(vec2<f32>(p.place.x, p.place.z - -10.06));
  let d = fmod(p.about.x - frame.wave.x + 540.0, 360.0) - 180.0;
  let metres = d * 0.017453292519943295 * r;
  let wave = frame.wave.y * exp(metres * metres / -50.0) * step(0.12, keen);
  let near = 1.0 - smoothstep(1.2, 9.0, length(p.place.xyz - frame.catchAt.xyz));
  let joy = frame.catchAt.w * near;
  let sad = frame.catchSad * near;
  let s = mix(frame.stand.x, frame.stand.y, side);
  let c = mix(frame.cheer.x, frame.cheer.y, side);
  let stand = max(max(smoothstep(1.0 - s, 1.15 - s, keen), wave), max(joy, sad * 0.7));
  let raise = max(max(smoothstep(1.0 - c, 1.2 - c, keen * 0.85 + phase * 0.15), wave), joy);
  let clap = mix(frame.clap.x, frame.clap.y, side) * step(0.2, keen) * (1.0 - raise);
  let groan =
    max(mix(frame.groan.x, frame.groan.y, side) * smoothstep(0.15, 0.45, keen), sad) *
    (1.0 - raise);
  let bounce = sin(t * 9.0 + phase * 40.0);
  let jump = stand * max(c, joy) * bounce * bounce * 0.11;
  let hide = step(1.5, p.seat.w);
  return State(stand * (1.0 - hide), raise, clap, groan, jump - hide * 50.0, sway);
}

fn buildOf(phase: f32) -> Build {
  let child = fract(phase * 17.93) < 0.07;
  let h = select(0.93 + fract(phase * 13.7) * 0.14, 0.72, child);
  let w = select(0.9 + fract(phase * 5.31) * 0.26, 0.75, child);
  return Build(h, w, (fract(phase * 3.17) - 0.5) * 0.4);
}

fn rotX(v: vec3<f32>, a: f32) -> vec3<f32> {
  let c = cos(a);
  let s = sin(a);
  return vec3<f32>(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}

fn hatColourOf(p: Person) -> vec3<f32> {
  let k = fract(p.about.z * 7.31);
  if k < 0.3 {
    return vec3<f32>(0.86, 0.85, 0.8);
  }
  if k < 0.5 {
    return vec3<f32>(0.55, 0.47, 0.33);
  }
  if k < 0.65 {
    return vec3<f32>(0.04, 0.06, 0.13);
  }
  return p.shirt.xyz * 0.85;
}

fn poseOf(p: Person, st: State) -> Pose {
  let clapBeat = sin(frame.time * 15.0 + p.about.z * 30.0) * 0.14;
  let pump = sin(frame.time * 7.0 + p.about.z * 25.0) * 0.18;
  let shoulderX =
    st.raise * (-2.75 + pump * min(st.jump * 8.0, 1.0)) - st.clap * 1.05 - st.groan * 2.55;
  let shoulderZ = st.raise * 0.3 - (st.clap * 0.42 + st.clap * clapBeat) + st.groan * 0.6;
  let elbowX = st.raise * 1.15 + st.clap * 0.25 - st.groan * 1.25;
  let a = st.stand * 1.5707963267948966;
  let build = buildOf(p.about.z);
  let yaw = p.place.w + build.turn * (1.0 - st.stand);
  return Pose(
      KNEE + rotX(HIP - KNEE, a) - HIP + vec3<f32>(st.sway, 0.0, 0.0),
      st.jump,
      vec2<f32>(cos(a), sin(a)),
      vec2<f32>(cos(shoulderX), sin(shoulderX)),
      vec2<f32>(cos(shoulderZ), sin(shoulderZ)),
      vec2<f32>(cos(elbowX), sin(elbowX)),
      vec2<f32>(cos(yaw), sin(yaw)),
      vec2<f32>(build.w, build.h),
      hatColourOf(p),
      select(
        vec3<f32>(p.pants.w * 0.62, p.pants.w * 0.45, p.pants.w * 0.3),
        vec3<f32>(p.pants.w * 0.75),
        (p.pants.w > 0.82),
      ),
    );
}

@compute @workgroup_size(64)
fn animate(@builtin(global_invocation_id) gid: vec3<u32>) {
  let id = gid.x;
  if id >= arrayLength(&states) {
    return;
  }
  let me = people[id];
  let st = stateOf(me);
  states[id] = st;
  poses[id] = poseOf(me, st);
}
