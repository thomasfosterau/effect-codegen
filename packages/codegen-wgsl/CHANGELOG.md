# @thomasfosterau/effect-codegen-wgsl

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1

## 0.2.0

### Minor Changes

- [#96](https://github.com/thomasfosterau/effect-codegen/pull/96) [`360bcae`](https://github.com/thomasfosterau/effect-codegen/commit/360bcae111725ad41b9ae670f22959a0bbc38b9b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `SpatialHash`, a GPU spatial-hash broad phase that finds the same pairs as effect-physics's `Broadphase.spatialHash`, and `Xpbd`, a kernel that steps many independent XPBD worlds at once (joints, muscles, distances, drives, ground contact) with `pack` and `unpack` between effect-physics worlds and its buffers.

- [#94](https://github.com/thomasfosterau/effect-codegen/pull/94) [`aaa4484`](https://github.com/thomasfosterau/effect-codegen/commit/aaa4484b7390f90703ac1747d89384002684fea4) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `WebGpuBackend`, effect-ext's `ComputeBackend` on WebGPU: arrays stay in device buffers, and kernels run as the passes `Kernel.plan` generates, with plans and pipelines cached. effect-ext and effect-platform-worker-shared are optional peers, needed only by this module. `UnsupportedKernel` now has a message.

## 0.1.0

### Minor Changes

- [#91](https://github.com/thomasfosterau/effect-codegen/pull/91) [`760e8f2`](https://github.com/thomasfosterau/effect-codegen/commit/760e8f26e3242e3d17f529f076f8a241792fa550) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Builder`: typed WGSL compute shaders written as generators, with atomics, workgroup memory, barriers, overrides, indirect dispatch arguments and host-shareable memory layout, linked into a module from their entry points.

- [#92](https://github.com/thomasfosterau/effect-codegen/pull/92) [`15a7b88`](https://github.com/thomasfosterau/effect-codegen/commit/15a7b88879ff0d8a310a0351b8002b3ca84ea904) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add WebGPU compute kernels: `Kernel.plan` plans a pass for effect-ext's backend-neutral kernels (element-wise ops with broadcasting, reductions, cumulative sums, histograms and Philox4x32-10 fills), and `Matmul`, `PointTransform` and `RadixSort` give tiled matrix multiplication, batched 4 × 4 point transforms and a stable radix sort.

### Patch Changes

- [#92](https://github.com/thomasfosterau/effect-codegen/pull/92) [`9918c81`](https://github.com/thomasfosterau/effect-codegen/commit/9918c81f5c6d4afdc235acf49286e074eb35c390) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Builder.for` types its counter as a `u32` unless its bounds are `i32`, and `Builder.Block` is exported as a type.

## 0.0.1

### Patch Changes

- [#58](https://github.com/thomasfosterau/effect-codegen/pull/58) [`e2d9f6b`](https://github.com/thomasfosterau/effect-codegen/commit/e2d9f6b35a38961f0202f0ea4f3e5c64b0114509) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add WGSL module scope: attributes, `enable`/`requires`/`diagnostic` directives, structures, functions and entry points, module-scope variables, `override`, `alias` and `const_assert`, and a whole-module node with `Printer.declaration` and `Printer.module`.

- [#43](https://github.com/thomasfosterau/effect-codegen/pull/43) [`77542ec`](https://github.com/thomasfosterau/effect-codegen/commit/77542ecb13658cd65e33fe28f4da071a11cf595e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add the WGSL package: identifiers, types, expressions and function-body statements, with a printer that adds the parentheses WGSL's grammar requires.
- Updated dependencies [[`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen@0.1.0
