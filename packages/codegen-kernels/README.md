# `@thomasfosterau/effect-codegen-kernels`

WGSL compute kernels for the backend-neutral `Kernel` descriptions of [effect-ext](https://github.com/thomasfosterau/effect-ext), built with [`@thomasfosterau/effect-codegen-wgsl`](../codegen-wgsl)'s `Builder`.

> [!WARNING]
> This package is highly experimental.

| Module      | What it gives you                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `Kernel`    | `plan(kernel, inputs, output)`: the WGSL source, entry point, workgroups to dispatch and uniform words for a kernel |
| `Philox`    | The Philox4x32-10 fills, matching effect-ext's `Random.keyedPhilox`, and their `Params` uniform                     |
| `Matmul`    | Tiled `f32` matrix multiplication with 16 × 16 tiles in workgroup memory                                            |
| `Transform` | One `Matrix4` applied to many packed `[x, y, z]` points, dividing by `w` as three.js does                           |
| `RadixSort` | A stable LSD radix sort of `u32` keys with `u32` values: count, scan and scatter kernels per 4-bit pass             |

Each module is specialised on its kernel's dtypes and shapes, so a backend can cache pipelines by source. Bindings are all in group 0: inputs at 0, 1, … and the output after them; Philox binds its `Params` uniform at 0 and the output at 1.

- **Element-wise** `Unary` and `Binary` kernels broadcast as NumPy does. Comparisons write `bool`, one byte per element, packed four to a `u32` word. `expm1`, `log1p` and `log10` are computed from WGSL's `exp`, `log` and `log2`.
- **Reductions** and **scans** run one invocation per output run (per element of the remaining axes), looping along the axis.
- **Histograms** count with `atomicAdd` into zeroed `u32` bins, over `[min, max]` with `max` in the last bin; NaN and out-of-range values are dropped.
- Inputs are `f32`, `i32` or `u32`. WebGPU has no `f64`, so a kernel that reads or writes one fails with `UnsupportedKernel`, as does an unknown op.

The tests snapshot each printed kernel and validate it with naga (see [codegen-wgsl's README](../codegen-wgsl/README.md#testing)). Running the kernels against effect-ext's conformance suite needs a WebGPU runtime, and lives in the WebGPU backend.
