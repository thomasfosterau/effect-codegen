@group(0) @binding(0) var<storage> input0: array<i32>;

@group(0) @binding(1) var<storage, read_write> output: array<i32>;

@compute @workgroup_size(64)
fn reduce_argmax(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 1u {
    let base = 0u;
    var best = input0[base + 0u * 1u];
    var index = 0u;
    for (var k = 1u; k < 10u; k++) {
      if input0[base + k * 1u] > best {
        best = input0[base + k * 1u];
        index = k;
      }
    }
    output[i] = i32(index);
  }
}
