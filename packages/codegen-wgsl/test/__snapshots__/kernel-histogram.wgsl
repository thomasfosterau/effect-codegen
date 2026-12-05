@group(0) @binding(0) var<storage> input0: array<f32>;

@group(0) @binding(1) var<storage, read_write> output: array<atomic<u32>>;

@compute @workgroup_size(64)
fn histogram(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 100u {
    let x = input0[i];
    if x >= -1.0 && x <= 1.0 {
      let bin = min(u32(floor((x - -1.0) * 5.0)), 9u);
      atomicAdd(&output[bin], 1u);
    }
  }
}
