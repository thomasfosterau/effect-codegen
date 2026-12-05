@group(0) @binding(0) var<storage> input0: array<f32>;

@group(0) @binding(1) var<storage> input1: array<f32>;

@group(0) @binding(2) var<storage, read_write> output: array<f32>;

fn element(i: u32) -> f32 {
  return input0[i] + input1[0u + i / 1u % 3u * 1u];
}

@compute @workgroup_size(64)
fn binary_add(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 12u {
    output[i] = element(i);
  }
}
