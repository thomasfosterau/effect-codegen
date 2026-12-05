@group(0) @binding(0) var<storage> input0: array<f32>;

@group(0) @binding(1) var<storage, read_write> output: array<f32>;

@compute @workgroup_size(64)
fn reduce_sum(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 3u {
    let base = 0u + i / 1u % 3u * 4u;
    var acc = 0.0;
    for (var k = 0u; k < 4u; k++) {
      acc += input0[base + k * 1u];
    }
    output[i] = acc;
  }
}
