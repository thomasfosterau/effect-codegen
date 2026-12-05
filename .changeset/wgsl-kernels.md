---
"@thomasfosterau/effect-codegen-wgsl": minor
---

Add WebGPU compute kernels: `Kernel.plan` plans a pass for effect-ext's backend-neutral kernels (element-wise ops with broadcasting, reductions, cumulative sums, histograms and Philox4x32-10 fills), and `Matmul`, `PointTransform` and `RadixSort` give tiled matrix multiplication, batched 4 × 4 point transforms and a stable radix sort.
