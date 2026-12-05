struct RadixParams {
  count: u32,
  shift: u32,
  groups: u32,
}

@group(0) @binding(0) var<uniform> params: RadixParams;

@group(0) @binding(1) var<storage> keys: array<u32>;

@group(0) @binding(2) var<storage> values: array<u32>;

@group(0) @binding(3) var<storage> offsets: array<u32>;

@group(0) @binding(4) var<storage, read_write> keysOut: array<u32>;

@group(0) @binding(5) var<storage, read_write> valuesOut: array<u32>;

var<workgroup> digits: array<u32, 256>;

@compute @workgroup_size(256)
fn radixScatter(
  @builtin(local_invocation_index) lid: u32,
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(num_workgroups) numGroups: vec3<u32>,
) {
  let g = wid.y * numGroups.x + wid.x;
  let i = g * 256u + lid;
  let valid = i < params.count;
  var key = 0u;
  var digit = 16u;
  if valid {
    key = keys[i];
    digit = (key >> params.shift) & 15u;
  }
  digits[lid] = digit;
  workgroupBarrier();
  var rank = 0u;
  for (var j = 0u; j < lid; j++) {
    if digits[j] == digit {
      rank++;
    }
  }
  if valid {
    let slot = offsets[digit * params.groups + g] + rank;
    keysOut[slot] = key;
    valuesOut[slot] = values[i];
  }
}
