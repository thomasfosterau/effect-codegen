struct TransformParams {
  matrix: mat4x4<f32>,
  count: u32,
}

@group(0) @binding(0) var<uniform> params: TransformParams;

@group(0) @binding(1) var<storage> points: array<f32>;

@group(0) @binding(2) var<storage, read_write> out: array<f32>;

@compute @workgroup_size(64)
fn applyMatrix4(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < params.count {
    let at = i * 3u;
    let p = params.matrix * vec4<f32>(points[at], points[at + 1u], points[at + 2u], 1.0);
    let q = p.xyz / p.w;
    out[at] = q.x;
    out[at + 1u] = q.y;
    out[at + 2u] = q.z;
  }
}
