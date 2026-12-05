struct HistogramParams {
  lo: f32,
  hi: f32,
}

@group(0) @binding(0) var<uniform> params: HistogramParams;

@group(0) @binding(1) var<storage> values: array<f32>;

@group(0) @binding(2) var<storage, read_write> bins: array<atomic<u32>, 64>;

@group(0) @binding(3) var<storage, read_write> total: atomic<u32>;

var<workgroup> local: array<atomic<u32>, 64>;

fn binOf(x: f32) -> u32 {
  let t = saturate((x - params.lo) / (params.hi - params.lo));
  return min(u32(t * 64.0), 63u);
}

fn addFloat(x: f32) {
  loop {
    let old = atomicLoad(&total);
    let swap = atomicCompareExchangeWeak(&total, old, bitcast<u32>(bitcast<f32>(old) + x));
    if swap.exchanged {
      break;
    }
  }
}

@compute @workgroup_size(64)
fn count(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  if gid.x < arrayLength(&values) {
    let x = values[gid.x];
    atomicAdd(&local[binOf(x)], 1u);
    addFloat(x);
  }
  workgroupBarrier();
  atomicAdd(&bins[lid], atomicLoad(&local[lid]));
}
