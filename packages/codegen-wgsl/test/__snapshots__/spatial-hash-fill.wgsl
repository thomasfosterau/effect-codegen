struct SpatialHashParams {
  count: u32,
  mask: u32,
  entryCapacity: u32,
  pairCapacity: u32,
  cellSize: f32,
}

@group(0) @binding(0) var<uniform> params: SpatialHashParams;

@group(0) @binding(1) var<storage> lower: array<vec4<f32>>;

@group(0) @binding(2) var<storage> upper: array<vec4<f32>>;

@group(0) @binding(3) var<storage, read_write> cursors: array<atomic<u32>>;

@group(0) @binding(4) var<storage, read_write> objects: array<u32>;

@group(0) @binding(5) var<storage, read_write> cells: array<vec4<i32>>;

fn cellOf(p: vec4<f32>, size: f32) -> vec3<i32> {
  return vec3<i32>(floor(p.xyz / size));
}

fn bucketOf(c: vec3<i32>, mask: u32) -> u32 {
  return ((bitcast<u32>(c.x) * 73856093u) ^ (bitcast<u32>(c.y) * 19349663u) ^
    (bitcast<u32>(c.z) * 83492791u)) &
    mask;
}

@compute @workgroup_size(64)
fn spatialHashFill(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let i = gid.y * (groups.x * 64u) + gid.x;
  if i < params.count {
    let lo = cellOf(lower[i], params.cellSize);
    let hi = cellOf(upper[i], params.cellSize);
    for (var x = lo.x; x < hi.x + 1i; x++) {
      for (var y = lo.y; y < hi.y + 1i; y++) {
        for (var z = lo.z; z < hi.z + 1i; z++) {
          let cell = vec3<i32>(x, y, z);
          let e = atomicAdd(&cursors[bucketOf(cell, params.mask)], 1u);
          if e < params.entryCapacity {
            objects[e] = i;
            cells[e] = vec4<i32>(cell, 0i);
          }
        }
      }
    }
  }
}
