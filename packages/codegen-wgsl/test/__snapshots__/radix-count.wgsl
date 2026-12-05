struct RadixParams {
  count: u32,
  shift: u32,
  groups: u32,
}

@group(0) @binding(0) var<uniform> params: RadixParams;

@group(0) @binding(1) var<storage> keys: array<u32>;

@group(0) @binding(2) var<storage, read_write> counts: array<u32>;

var<workgroup> digitCounts: array<atomic<u32>, 16>;

@compute @workgroup_size(256)
fn radixCount(
  @builtin(local_invocation_index) lid: u32,
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(num_workgroups) numGroups: vec3<u32>,
) {
  let g = wid.y * numGroups.x + wid.x;
  let i = g * 256u + lid;
  if i < params.count {
    atomicAdd(&digitCounts[(keys[i] >> params.shift) & 15u], 1u);
  }
  workgroupBarrier();
  if lid < 16u {
    counts[lid * params.groups + g] = atomicLoad(&digitCounts[lid]);
  }
}
