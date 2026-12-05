struct DispatchIndirectArgs {
  x: u32,
  y: u32,
  z: u32,
}

override BLOCK: u32 = 64u;

@group(0) @binding(0) var<storage, read_write> live: atomic<u32>;

@group(0) @binding(1) var<storage, read_write> dispatch: DispatchIndirectArgs;

@compute @workgroup_size(1)
fn size() {
  let n = atomicLoad(&live);
  dispatch = DispatchIndirectArgs((n + (BLOCK - 1u)) / BLOCK, 1u, 1u);
}
