@group(0) @binding(0) var<storage> input0: array<f32>;

@group(0) @binding(1) var<storage, read_write> output: array<f32>;

fn element(i: u32) -> f32 {
  return select(
      log(1.0 + input0[i]) * input0[i] / (1.0 + input0[i] - 1.0),
      input0[i],
      1.0 + input0[i] == 1.0,
    );
}

@compute @workgroup_size(64)
fn unary_log1p(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 8u {
    output[i] = element(i);
  }
}
