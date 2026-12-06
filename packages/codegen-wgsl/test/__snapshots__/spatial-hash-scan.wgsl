struct SpatialHashParams {
  count: u32,
  mask: u32,
  entryCapacity: u32,
  pairCapacity: u32,
  cellSize: f32,
}

@group(0) @binding(0) var<uniform> params: SpatialHashParams;

@group(0) @binding(1) var<storage> counts: array<u32>;

@group(0) @binding(2) var<storage, read_write> starts: array<u32>;

@group(0) @binding(3) var<storage, read_write> cursors: array<u32>;

var<workgroup> partials: array<u32, 256>;

@compute @workgroup_size(256)
fn spatialHashScan(@builtin(local_invocation_index) lid: u32) {
  let total = params.mask + 1u;
  let chunk = (total + 255u) / 256u;
  let start = min(lid * chunk, total);
  let end = min(start + chunk, total);
  var sum = 0u;
  for (var j = start; j < end; j++) {
    sum += counts[j];
  }
  partials[lid] = sum;
  workgroupBarrier();
  var offset = 1u;
  while offset < 256u {
    var below = 0u;
    if lid >= offset {
      below = partials[lid - offset];
    }
    workgroupBarrier();
    partials[lid] += below;
    workgroupBarrier();
    offset <<= 1u;
  }
  var running = partials[lid] - sum;
  for (var j_2 = start; j_2 < end; j_2++) {
    starts[j_2] = running;
    cursors[j_2] = running;
    running += counts[j_2];
  }
  if lid == 255u {
    starts[total] = partials[lid];
  }
}
