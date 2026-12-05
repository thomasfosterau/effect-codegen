@group(0) @binding(0) var<storage> input0: array<i32>;

@group(0) @binding(1) var<storage, read_write> output: array<i32>;

fn element(i: u32) -> i32 {
  return -input0[i];
}

@compute @workgroup_size(64)
fn unary_negative(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 8u {
    output[i] = element(i);
  }
}
