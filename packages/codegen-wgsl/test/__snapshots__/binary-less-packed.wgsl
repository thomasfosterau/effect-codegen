@group(0) @binding(0) var<storage> input0: array<f32>;

@group(0) @binding(1) var<storage> input1: array<i32>;

@group(0) @binding(2) var<storage, read_write> output: array<u32>;

fn element(i: u32) -> bool {
  return input0[i] < f32(input1[0u + i / 5u % 2u * 1u]);
}

@compute @workgroup_size(64)
fn binary_less(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 3u {
    var word = 0u;
    if i * 4u + 0u < 10u {
      word |= select(0u, 1u, element(i * 4u + 0u)) << 0u;
    }
    if i * 4u + 1u < 10u {
      word |= select(0u, 1u, element(i * 4u + 1u)) << 8u;
    }
    if i * 4u + 2u < 10u {
      word |= select(0u, 1u, element(i * 4u + 2u)) << 16u;
    }
    if i * 4u + 3u < 10u {
      word |= select(0u, 1u, element(i * 4u + 3u)) << 24u;
    }
    output[i] = word;
  }
}
