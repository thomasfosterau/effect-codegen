---
"@thomasfosterau/effect-codegen-wgsl": minor
---

Add `SpatialHash`, a GPU spatial-hash broad phase that finds the same pairs as effect-physics's `Broadphase.spatialHash`, and `Xpbd`, a kernel that steps many independent XPBD worlds at once (joints, muscles, distances, drives, ground contact) with `pack` and `unpack` between effect-physics worlds and its buffers.
