struct MatmulParams {
  m: u32,
  n: u32,
  k: u32,
}

@group(0) @binding(0) var<uniform> params: MatmulParams;

@group(0) @binding(1) var<storage> a: array<f32>;

@group(0) @binding(2) var<storage> b: array<f32>;

@group(0) @binding(3) var<storage, read_write> c: array<f32>;

var<workgroup> tileA: array<f32, 256>;

var<workgroup> tileB: array<f32, 256>;

@compute @workgroup_size(16, 16)
fn matmul(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  let row = wid.y * 16u + lid.y;
  let col = wid.x * 16u + lid.x;
  let slot = lid.y * 16u + lid.x;
  var acc = 0.0;
  let tiles = (params.k + 15u) / 16u;
  for (var t = 0u; t < tiles; t++) {
    let ac = t * 16u + lid.x;
    let br = t * 16u + lid.y;
    tileA[slot] = 0.0;
    tileB[slot] = 0.0;
    if row < params.m && ac < params.k {
      tileA[slot] = a[row * params.k + ac];
    }
    if br < params.k && col < params.n {
      tileB[slot] = b[br * params.n + col];
    }
    workgroupBarrier();
    for (var e = 0u; e < 16u; e++) {
      acc += tileA[lid.y * 16u + e] * tileB[e * 16u + lid.x];
    }
    workgroupBarrier();
  }
  if row < params.m && col < params.n {
    c[row * params.n + col] = acc;
  }
}
