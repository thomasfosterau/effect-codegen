# `@thomasfosterau/effect-codegen-kernels`

WGSL compute kernels for the backend-neutral `Kernel` descriptions of [effect-ext](https://github.com/thomasfosterau/effect-ext), built with [`@thomasfosterau/effect-codegen-wgsl`](../codegen-wgsl)'s `Builder`.

> [!WARNING]
> This package is highly experimental.

| Module   | What it gives you                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `Philox` | `u32` and `f32` fills matching effect-ext's `Random.keyedPhilox`, and the layout of their `Params` uniform |

WebGPU has no `f64`, so `f64` kernels are not generated here.

The tests snapshot each printed kernel and validate it with naga (see [codegen-wgsl's README](../codegen-wgsl/README.md#testing)). Running the kernels against effect-ext's conformance suite needs a WebGPU runtime, and lives in the WebGPU backend.
