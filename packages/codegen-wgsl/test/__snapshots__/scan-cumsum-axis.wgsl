@group(0) @binding(0) var<storage> input0: array<i32>;

@group(0) @binding(1) var<storage, read_write> output: array<i32>;

@compute @workgroup_size(64)
fn scan_cumsum(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 4u {
    let base = 0u + i / 1u % 4u * 1u;
    var acc = 0i;
    for (var k = 0u; k < 3u; k++) {
      let at = base + k * 4u;
      acc += input0[at];
      output[at] = acc;
    }
  }
}
