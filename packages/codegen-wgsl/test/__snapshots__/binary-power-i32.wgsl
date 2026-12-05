@group(0) @binding(0) var<storage> input0: array<i32>;

@group(0) @binding(1) var<storage> input1: array<i32>;

@group(0) @binding(2) var<storage, read_write> output: array<i32>;

fn pow_i32(base: i32, exponent: i32) -> i32 {
  var result = 1i;
  var b = base;
  var e = exponent;
  if e < 0i {
    return 0i;
  }
  while e > 0i {
    if (e & 1i) == 1i {
      result *= b;
    }
    b *= b;
    e >>= 1u;
  }
  return result;
}

fn element(i: u32) -> i32 {
  return pow_i32(input0[i], input1[i]);
}

@compute @workgroup_size(64)
fn binary_power(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < 5u {
    output[i] = element(i);
  }
}
