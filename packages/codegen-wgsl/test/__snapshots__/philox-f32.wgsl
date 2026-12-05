struct PhiloxParams {
  k0: u32,
  k1: u32,
  stream: u32,
  b: u32,
  c: u32,
  count: u32,
}

@group(0) @binding(0) var<uniform> params: PhiloxParams;

@group(0) @binding(1) var<storage, read_write> out: array<f32>;

fn mulhi(a: u32, b: u32) -> u32 {
  let a0 = a & 65535u;
  let a1 = a >> 16u;
  let b0 = b & 65535u;
  let b1 = b >> 16u;
  let mid1 = a1 * b0;
  let mid2 = a0 * b1;
  let carry = (((a0 * b0) >> 16u) + (mid1 & 65535u) + (mid2 & 65535u)) >> 16u;
  return a1 * b1 + (mid1 >> 16u) + (mid2 >> 16u) + carry;
}

fn philox(a: u32, p: PhiloxParams) -> u32 {
  var k0 = p.k0;
  var k1 = p.k1;
  var c0 = a;
  var c1 = p.b;
  var c2 = p.c;
  var c3 = p.stream;
  for (var round = 0u; round < 10u; round++) {
    let hi0 = mulhi(3528531795u, c0);
    let lo0 = 3528531795u * c0;
    let hi1 = mulhi(3449720151u, c2);
    let lo1 = 3449720151u * c2;
    c0 = hi1 ^ c1 ^ k0;
    c1 = lo1;
    c2 = hi0 ^ c3 ^ k1;
    c3 = lo0;
    k0 += 2654435769u;
    k1 += 3144134277u;
  }
  return c0;
}

@compute @workgroup_size(64)
fn philoxF32(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < params.count {
    out[i] = f32(philox(i, params) >> 8u) * 5.960464477539063e-8;
  }
}
