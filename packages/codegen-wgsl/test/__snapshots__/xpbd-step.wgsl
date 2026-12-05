struct XpbdWorld {
  bodyStart: u32,
  bodyCount: u32,
  jointStart: u32,
  jointCount: u32,
  distanceStart: u32,
  distanceCount: u32,
  driveStart: u32,
  driveCount: u32,
  gravity: vec3<f32>,
  friction: f32,
  ground: vec4<f32>,
  hasGround: u32,
  contactIterations: u32,
  rollingFriction: f32,
}

struct XpbdParams {
  h: f32,
  substeps: u32,
  worlds: u32,
}

struct XpbdBody {
  position: vec3<f32>,
  orientation: vec4<f32>,
  velocity: vec3<f32>,
  angularVelocity: vec3<f32>,
  previousPosition: vec3<f32>,
  previousOrientation: vec4<f32>,
}

struct XpbdCollider {
  inverseInertia: vec3<f32>,
  inverseMass: f32,
  endA: vec3<f32>,
  radius: f32,
  endB: vec3<f32>,
}

struct XpbdJoint {
  parent: i32,
  child: i32,
  kind: u32,
  omega: f32,
  inParent: vec3<f32>,
  limitMin: f32,
  inChild: vec3<f32>,
  limitMax: f32,
  axis: vec3<f32>,
  zeta: f32,
  aim: vec4<f32>,
  load: f32,
}

struct XpbdDistance {
  a: i32,
  b: i32,
  length: f32,
  compliance: f32,
  pointA: vec3<f32>,
  pointB: vec3<f32>,
}

struct XpbdDrive {
  body: i32,
  omega: f32,
  zeta: f32,
  mass: f32,
  position: vec3<f32>,
  inertia: f32,
  orientation: vec4<f32>,
  massRatio: f32,
  inertiaRatio: f32,
}

@group(0) @binding(0) var<uniform> params: XpbdParams;

@group(0) @binding(1) var<storage, read_write> bodies: array<XpbdBody>;

@group(0) @binding(2) var<storage> colliders: array<XpbdCollider>;

@group(0) @binding(3) var<storage> joints: array<XpbdJoint>;

@group(0) @binding(4) var<storage> distances: array<XpbdDistance>;

@group(0) @binding(5) var<storage> drives: array<XpbdDrive>;

@group(0) @binding(6) var<storage> worlds: array<XpbdWorld>;

var<private> friction: f32;

var<private> rollingFriction: f32;

fn multiply(a: vec4<f32>, b: vec4<f32>) -> vec4<f32> {
  return vec4<f32>(
      a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    );
}

fn spin(q: vec4<f32>, r: vec3<f32>) -> vec4<f32> {
  let next = q + multiply(vec4<f32>(r, 0.0), q) * 0.5;
  let l = length(next);
  return select(next, next / l, (l > 0.0));
}

fn isDynamic(b: i32) -> bool {
  if b < 0i {
    return false;
  }
  return colliders[b].inverseMass > 0.0;
}

fn rotationVector(q: vec4<f32>) -> vec3<f32> {
  let s = select(1.0, -1.0, (q.w < 0.0));
  let sine = length(q.xyz);
  if sine < 1e-9 {
    return q.xyz * (s * 2.0);
  }
  return q.xyz * (s * (atan2(sine, abs(q.w)) * 2.0 / sine));
}

fn rotate(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
  let t = cross(q.xyz, v) * 2.0;
  return v + t * q.w + cross(q.xyz, t);
}

fn inverseInertia(b: i32, v: vec3<f32>) -> vec3<f32> {
  let q = bodies[b].orientation;
  return rotate(q, rotate(vec4<f32>(-q.xyz, q.w), v) * colliders[b].inverseInertia);
}

fn angularWeight(b: i32, n: vec3<f32>) -> f32 {
  if !isDynamic(b) {
    return 0.0;
  }
  return dot(n, inverseInertia(b, n));
}

fn muscleCompliance(omega: f32, load: f32, h: f32, w: f32) -> f32 {
  let k = omega * omega * h * h;
  if load >= 0.0 {
    return 1.0 / (load * k);
  }
  let fraction = k / (k + 1.0);
  return w * (1.0 - fraction) / fraction;
}

fn turnBody(b: i32, p: vec3<f32>, sign: f32) {
  bodies[b].orientation = spin(bodies[b].orientation, inverseInertia(b, p) * sign);
}

fn applyAngular(b1: i32, b2: i32, correction: vec3<f32>, compliance: f32) {
  let c = length(correction);
  if c < 1e-9 {
    return;
  }
  let n = correction / c;
  let w = angularWeight(b1, n) + angularWeight(b2, n);
  if w <= 0.0 {
    return;
  }
  let p = n * (c / (w + compliance));
  if isDynamic(b1) {
    turnBody(b1, p, 1.0);
  }
  if isDynamic(b2) {
    turnBody(b2, p, -1.0);
  }
}

fn solveMuscle(j: u32, h: f32) {
  let p = joints[j].parent;
  let c = joints[j].child;
  let want = multiply(bodies[p].orientation, joints[j].aim);
  let error = rotationVector(
    multiply(want, vec4<f32>(-bodies[c].orientation.xyz, bodies[c].orientation.w)),
  );
  let e = length(error);
  if e <= 1e-9 {
    return;
  }
  let n = error / e;
  let w = angularWeight(p, n) + angularWeight(c, n);
  applyAngular(p, c, -error, muscleCompliance(joints[j].omega, joints[j].load, h, w));
}

fn solveHinge(j: u32) {
  let p = joints[j].parent;
  let c = joints[j].child;
  let axis = joints[j].axis;
  applyAngular(
    p,
    c,
    cross(rotate(bodies[p].orientation, axis), rotate(bodies[c].orientation, axis)),
    0.0,
  );
  let angle = dot(
    rotationVector(
      multiply(
        vec4<f32>(-bodies[p].orientation.xyz, bodies[p].orientation.w),
        bodies[c].orientation,
      ),
    ),
    axis,
  );
  let clamped = min(joints[j].limitMax, max(joints[j].limitMin, angle));
  if clamped == angle {
    return;
  }
  applyAngular(p, c, rotate(bodies[p].orientation, axis) * (angle - clamped), 0.0);
}

fn solveCone(j: u32) {
  let p = joints[j].parent;
  let c = joints[j].child;
  let r = rotationVector(
    multiply(vec4<f32>(-bodies[p].orientation.xyz, bodies[p].orientation.w), bodies[c].orientation),
  );
  let angle = length(r);
  if angle <= joints[j].limitMax {
    return;
  }
  applyAngular(
    p,
    c,
    rotate(bodies[p].orientation, r) * ((angle - joints[j].limitMax) / angle),
    0.0,
  );
}

fn anchorOffset(b: i32, local: vec3<f32>) -> vec3<f32> {
  if b < 0i {
    return local;
  }
  return rotate(bodies[b].orientation, local);
}

fn centre(b: i32) -> vec3<f32> {
  if b < 0i {
    return vec3<f32>(0.0);
  }
  return bodies[b].position;
}

fn linearWeight(b: i32, r: vec3<f32>, n: vec3<f32>) -> f32 {
  if !isDynamic(b) {
    return 0.0;
  }
  let rn = cross(r, n);
  return colliders[b].inverseMass + dot(rn, inverseInertia(b, rn));
}

fn applyPositional(
  b1: i32,
  r1: vec3<f32>,
  b2: i32,
  r2: vec3<f32>,
  correction: vec3<f32>,
  compliance: f32,
) {
  let c = length(correction);
  if c < 1e-9 {
    return;
  }
  let n = correction / c;
  let w = linearWeight(b1, r1, n) + linearWeight(b2, r2, n);
  if w <= 0.0 {
    return;
  }
  let p = n * (c / (w + compliance));
  if isDynamic(b1) {
    bodies[b1].position += p * colliders[b1].inverseMass;
    turnBody(b1, cross(r1, p), 1.0);
  }
  if isDynamic(b2) {
    bodies[b2].position -= p * colliders[b2].inverseMass;
    turnBody(b2, cross(r2, p), -1.0);
  }
}

fn solveAnchors(
  b1: i32,
  local1: vec3<f32>,
  b2: i32,
  local2: vec3<f32>,
  rest: f32,
  compliance: f32,
) {
  let r1 = anchorOffset(b1, local1);
  let r2 = anchorOffset(b2, local2);
  var gap = centre(b2) + r2 - (centre(b1) + r1);
  if rest > 0.0 {
    let apart = length(gap);
    if apart < 1e-12 {
      return;
    }
    gap = gap * ((apart - rest) / apart);
  }
  applyPositional(b1, r1, b2, r2, gap, compliance);
}

fn solveJoint(j: u32, h: f32) {
  if joints[j].omega > 0.0 {
    solveMuscle(j, h);
  }
  if joints[j].kind == 1u {
    solveHinge(j);
  } else if joints[j].kind == 2u {
    solveCone(j);
  }
  solveAnchors(joints[j].parent, joints[j].inParent, joints[j].child, joints[j].inChild, 0.0, 0.0);
}

fn solveDrive(d: u32, h: f32) {
  if drives[d].omega <= 0.0 {
    return;
  }
  let b = drives[d].body;
  let w2 = drives[d].omega * drives[d].omega * h * h;
  applyPositional(
    b,
    vec3<f32>(0.0),
    -1i,
    vec3<f32>(0.0),
    drives[d].position - bodies[b].position,
    1.0 / (drives[d].mass * w2),
  );
  applyAngular(
    b,
    -1i,
    rotationVector(
      multiply(
        drives[d].orientation,
        vec4<f32>(-bodies[b].orientation.xyz, bodies[b].orientation.w),
      ),
    ),
    1.0 / (drives[d].inertia * w2),
  );
}

fn slide(b1: i32, r1: vec3<f32>, b2: i32, r2: vec3<f32>, depth: f32, d: vec3<f32>, n: vec3<f32>) {
  let t = d - n * dot(n, d);
  let slip = length(t);
  if slip < 1e-9 {
    return;
  }
  let k = -min(1.0, friction * depth / slip);
  applyPositional(b1, r1, b2, r2, t * k, 0.0);
}

fn turned(b: i32) -> vec3<f32> {
  if !isDynamic(b) {
    return vec3<f32>(0.0);
  }
  return rotationVector(
      multiply(
        bodies[b].orientation,
        vec4<f32>(-bodies[b].previousOrientation.xyz, bodies[b].previousOrientation.w),
      ),
    );
}

fn roll(b1: i32, b2: i32, depth: f32, radius: f32, n: vec3<f32>) {
  if rollingFriction <= 0.0 {
    return;
  }
  let d = turned(b1) - turned(b2);
  let t = d - n * dot(n, d);
  let angle = length(t);
  if angle < 1e-12 {
    return;
  }
  let k = -min(1.0, rollingFriction * depth / (radius * angle));
  applyAngular(b1, b2, t * k, 0.0);
}

fn solveGround(ground: vec4<f32>, b: i32, end: vec3<f32>) {
  let n = ground.xyz;
  let radius = colliders[b].radius;
  let reach = rotate(bodies[b].orientation, end);
  let depth = radius - (dot(n, bodies[b].position + reach) + ground.w);
  if depth <= 0.0 {
    return;
  }
  applyPositional(b, reach, -1i, vec3<f32>(0.0), n * depth, 0.0);
  let was = bodies[b].previousPosition + rotate(bodies[b].previousOrientation, end);
  let now = rotate(bodies[b].orientation, end);
  slide(b, now, -1i, vec3<f32>(0.0), depth, bodies[b].position + now - was, n);
  roll(b, -1i, depth, radius, n);
}

fn dampJoint(j: u32, h: f32) {
  if joints[j].omega <= 0.0 || joints[j].zeta <= 0.0 {
    return;
  }
  let p = joints[j].parent;
  let c = joints[j].child;
  let relative = bodies[c].angularVelocity - bodies[p].angularVelocity;
  let rate = length(relative);
  if rate < 1e-9 {
    return;
  }
  let n = relative / rate;
  let weights = angularWeight(p, n) + angularWeight(c, n);
  let load = select(1.0 / weights, joints[j].load, (joints[j].load >= 0.0));
  let ch = joints[j].zeta * 2.0 * joints[j].omega * load * h;
  let impulse = n * (rate * ch / (weights * ch + 1.0));
  if isDynamic(p) {
    bodies[p].angularVelocity += inverseInertia(p, impulse);
  }
  if isDynamic(c) {
    bodies[c].angularVelocity -= inverseInertia(c, impulse);
  }
}

fn dampDrive(d: u32, h: f32) {
  if drives[d].omega <= 0.0 || drives[d].zeta <= 0.0 {
    return;
  }
  let b = drives[d].body;
  let c = drives[d].zeta * 2.0 * drives[d].omega * h;
  bodies[b].velocity *= 1.0 / (c * drives[d].massRatio + 1.0);
  bodies[b].angularVelocity *= 1.0 / (c * drives[d].inertiaRatio + 1.0);
}

fn substep(w: u32, h: f32) {
  let first = i32(worlds[w].bodyStart);
  let last = first + i32(worlds[w].bodyCount);
  for (var b = first; b < last; b++) {
    if isDynamic(b) {
      bodies[b].previousPosition = bodies[b].position;
      bodies[b].velocity += worlds[w].gravity * h;
      bodies[b].position += bodies[b].velocity * h;
      bodies[b].previousOrientation = bodies[b].orientation;
      bodies[b].orientation = spin(bodies[b].orientation, bodies[b].angularVelocity * h);
    }
  }
  let jointEnd = worlds[w].jointStart + worlds[w].jointCount;
  for (var j = worlds[w].jointStart; j < jointEnd; j++) {
    solveJoint(j, h);
  }
  for (var d = worlds[w].distanceStart; d <
    worlds[w].distanceStart + worlds[w].distanceCount; d++) {
    solveAnchors(
      distances[d].a,
      distances[d].pointA,
      distances[d].b,
      distances[d].pointB,
      distances[d].length,
      distances[d].compliance / (h * h),
    );
  }
  let driveEnd = worlds[w].driveStart + worlds[w].driveCount;
  for (var d_2 = worlds[w].driveStart; d_2 < driveEnd; d_2++) {
    solveDrive(d_2, h);
  }
  if worlds[w].hasGround != 0u {
    for (var iteration = 0u; iteration < worlds[w].contactIterations; iteration++) {
      for (var b_2 = first; b_2 < last; b_2++) {
        if isDynamic(b_2) {
          solveGround(worlds[w].ground, b_2, colliders[b_2].endA);
          solveGround(worlds[w].ground, b_2, colliders[b_2].endB);
        }
      }
    }
  }
  for (var b_3 = first; b_3 < last; b_3++) {
    if isDynamic(b_3) {
      let k = 1.0 / h;
      bodies[b_3].velocity = (bodies[b_3].position - bodies[b_3].previousPosition) * k;
      bodies[b_3].angularVelocity =
        rotationVector(
          multiply(
            bodies[b_3].orientation,
            vec4<f32>(-bodies[b_3].previousOrientation.xyz, bodies[b_3].previousOrientation.w),
          ),
        ) *
        k;
    }
  }
  for (var j_2 = worlds[w].jointStart; j_2 < jointEnd; j_2++) {
    dampJoint(j_2, h);
  }
  for (var d_3 = worlds[w].driveStart; d_3 < driveEnd; d_3++) {
    dampDrive(d_3, h);
  }
}

@compute @workgroup_size(64)
fn xpbdStep(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let w = gid.y * (groups.x * 64u) + gid.x;
  if w < params.worlds {
    friction = worlds[w].friction;
    rollingFriction = worlds[w].rollingFriction;
    for (var n = 0u; n < params.substeps; n++) {
      substep(w, params.h);
    }
  }
}
