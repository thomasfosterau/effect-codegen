@group(0) @binding(0) var<storage> input: array<f32>;

@group(0) @binding(1) var<storage, read_write> partials: array<f32>;

var<workgroup> scratch: array<f32, 256>;

@compute @workgroup_size(256)
fn reduceSum(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_index) lid: u32,
  @builtin(workgroup_id) wid: vec3<u32>,
) {
  let n = arrayLength(&input);
  var value = 0.0;
  if gid.x < n {
    value = input[gid.x];
  }
  scratch[lid] = value;
  workgroupBarrier();
  var stride = 128u;
  while stride > 0u {
    if lid < stride {
      scratch[lid] += scratch[lid + stride];
    }
    workgroupBarrier();
    stride >>= 1u;
  }
  if lid == 0u {
    partials[wid.x] = scratch[0u];
  }
}
