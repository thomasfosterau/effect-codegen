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

@group(0) @binding(3) var<storage> starts: array<u32>;

@group(0) @binding(4) var<storage> objects: array<u32>;

@group(0) @binding(5) var<storage> cells: array<vec4<i32>>;

@group(0) @binding(6) var<storage, read_write> pairs: array<vec2<u32>>;

@group(0) @binding(7) var<storage, read_write> pairCount: array<atomic<u32>>;

fn bucketOf(c: vec3<i32>, mask: u32) -> u32 {
  return ((bitcast<u32>(c.x) * 73856093u) ^ (bitcast<u32>(c.y) * 19349663u) ^
    (bitcast<u32>(c.z) * 83492791u)) &
    mask;
}

fn cellOf(p: vec4<f32>, size: f32) -> vec3<i32> {
  return vec3<i32>(floor(p.xyz / size));
}

@compute @workgroup_size(64)
fn spatialHashCollect(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  let e = gid.y * (groups.x * 64u) + gid.x;
  let used = min(starts[params.mask + 1u], params.entryCapacity);
  if e < used {
    let i = objects[e];
    let cell = cells[e];
    let bucket = bucketOf(cell.xyz, params.mask);
    let loI = lower[i];
    let hiI = upper[i];
    for (var f = starts[bucket]; f < min(starts[bucket + 1u], used); f++) {
      let j = objects[f];
      let other = cells[f];
      if j <= i || any(other != cell) {
        continue;
      }
      let loJ = lower[j];
      let hiJ = upper[j];
      if loI.x > hiJ.x || loJ.x > hiI.x || loI.y > hiJ.y || loJ.y > hiI.y || loI.z > hiJ.z ||
        loJ.z > hiI.z {
        continue;
      }
      let first = cellOf(max(loI, loJ), params.cellSize);
      if all(first == cell.xyz) {
        let slot = atomicAdd(&pairCount[0u], 1u);
        if slot < params.pairCapacity {
          pairs[slot] = vec2<u32>(i, j);
        }
      }
    }
  }
}
