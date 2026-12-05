---
"@thomasfosterau/effect-codegen-wgsl": minor
---

Add `WebGpuBackend`, effect-ext's `ComputeBackend` on WebGPU: arrays stay in device buffers, and kernels run as the passes `Kernel.plan` generates, with plans and pipelines cached. effect-ext and effect-platform-worker-shared are optional peers, needed only by this module. `UnsupportedKernel` now has a message.
