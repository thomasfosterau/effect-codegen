# `@thomasfosterau/effect-codegen-wgsl`

[WGSL](https://www.w3.org/TR/WGSL/) (WebGPU Shading Language) syntax trees and printers, built on [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental.

## Modules

| Module                                                      | What it gives you                                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `Identifier`                                                | `make` checks a name against WGSL's rules; reserved words are refused, since WGSL can't escape  |
| `Ast`                                                       | Types, expressions and function-body statements                                                 |
| `Declaration`                                               | Attributes, directives, module-scope declarations and the whole `Module`                        |
| `Printer`                                                   | `type`, `expression`, `statement`, `declaration` and `module`, each turning a node into a `Doc` |
| `Builder`                                                   | Typed expressions and statements in generators, linked into a module from its entry points      |
| `Kernel`, `Philox`, `Matmul`, `PointTransform`, `RadixSort` | WebGPU compute kernels; see [Kernels](#kernels)                                                 |
| `SpatialHash`, `Xpbd`                                       | GPU broad phase and XPBD for many worlds; see [Physics](#physics)                               |
| `WebGpuBackend`                                             | effect-ext's `ComputeBackend` on WebGPU; see [WebGPU backend](#webgpu-backend)                  |

Nodes follow the core package's [node convention](../codegen/README.md#defining-nodes): constructors validate their fields, so an out-of-range literal (`2147483648i`), a storage access mode on a `function` pointer or a `switch` without exactly one `default` can't be built, and printing never fails.

WGSL's expression grammar isn't a precedence ladder: shifts and bitwise operators take only unary operands, comparisons don't chain, and `&&`, `||`, `&`, `|` and `^` chain only with themselves. The printer adds exactly the parentheses that requires (`(a & b) | c`, `(x + y) << s`, `(p && q) || r`), and parenthesises ordering comparisons inside argument lists, where `f(a < b, c > d)` would read as a template list.

```ts
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-wgsl/Printer"
import * as Doc from "@thomasfosterau/effect-codegen/Printer"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Result from "effect/Result"

const name = (text: string) => Result.getOrThrow(Identifier.make(text))
const ident = (text: string) => new Ast.Ident({ name: name(text) })

const statement = new Ast.Let({
  name: name("mask"),
  value: new Ast.Binary({
    op: "|",
    left: new Ast.Binary({ op: "&", left: ident("bits"), right: ident("keep") }),
    right: new Ast.IntLiteral({ value: new Literal.IntegerLiteral({ value: 1n }), suffix: "u" })
  })
})

Doc.print(Printer.statement(statement)) // "let mask = (bits & keep) | 1u;"
```

A whole shader is a `Declaration.Module`: directives (`enable`, `requires`, `diagnostic`), then structures, functions, module-scope variables, `override`s, `const`s, `alias`es and `const_assert`s. An entry point is a function with a stage attribute. Print it into a source file with the core package's `SourceFile` and `Emitter`:

```ts
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import * as Declaration from "@thomasfosterau/effect-codegen-wgsl/Declaration"
import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-wgsl/Printer"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Result from "effect/Result"

const name = (text: string) => Result.getOrThrow(Identifier.make(text))
const u32 = (value: bigint) => new Ast.IntLiteral({ value: new Literal.IntegerLiteral({ value }), suffix: "u" })
const ident = (text: string) => new Ast.Ident({ name: name(text) })

const shader = new Declaration.Module({
  directives: [],
  declarations: [
    new Declaration.GlobalVar({
      attributes: [
        new Declaration.ValueAttribute({ name: "group", value: u32(0n) }),
        new Declaration.ValueAttribute({ name: "binding", value: u32(0n) })
      ],
      name: name("data"),
      addressSpace: "storage",
      access: "read_write",
      type: new Ast.ArrayType({ element: new Ast.Scalar({ kind: "u32" }) })
    }),
    new Declaration.Fn({
      attributes: [new Declaration.FlagAttribute({ name: "compute" }), new Declaration.WorkgroupSize({ x: u32(64n) })],
      name: name("main"),
      params: [
        new Declaration.Param({
          attributes: [new Declaration.Builtin({ value: "global_invocation_id" })],
          name: name("id"),
          type: new Ast.Vector({ size: 3, component: "u32" })
        })
      ],
      body: [
        new Ast.Assign({
          target: new Ast.Index({
            base: ident("data"),
            index: new Ast.Member({ base: ident("id"), member: name("x") })
          }),
          op: "*=",
          value: u32(2n)
        })
      ]
    })
  ]
})

SourceFile.make({ path: "double.wgsl", content: Printer.module(shader) })
// @group(0u) @binding(0u) var<storage, read_write> data: array<u32>;
//
// @compute @workgroup_size(64u)
// fn main(@builtin(global_invocation_id) id: vec3<u32>) {
//   data[id.x] *= 2u;
// }
```

The tests build a vertex and fragment shader and a compute shader end to end ([`test/Module.test.ts`](test/Module.test.ts)), and the builder's tests a crowd animation pass, a workgroup reduction, an atomic histogram and an indirect dispatch ([`test/Builder.test.ts`](test/Builder.test.ts)), each snapshotted and validated.

## Builder

`Builder` writes compute shaders as TypeScript: expressions carry their WGSL type (`W.vec3f(1).mul(0.5).x` is an `Expr<f32>`), statements are effects yielded in a generator, and declarations are values that refer to each other. `compile` links a module holding exactly what its entry points reach, each declaration once, and lists its bindings in slot order with the entries that use them.

```ts
import * as W from "@thomasfosterau/effect-codegen-wgsl/Builder"
import * as Effect from "effect/Effect"

const io = W.group(0, {
  input: W.storage(W.array(W.f32)),
  partials: W.storage(W.array(W.f32), "read_write")
})
const scratch = W.workgroup("scratch", W.array(W.f32, 256))

// Each workgroup sums its slice in shared memory and writes one partial sum.
const reduceSum = W.compute(
  "reduceSum",
  { workgroupSize: 256, builtins: { gid: "global_invocation_id", lid: "local_invocation_index", wid: "workgroup_id" } },
  function* ({ gid, lid, wid }) {
    const { input, partials } = io.$
    const value = yield* W.var("value", W.f32(0))
    yield* W.if(gid.x.lt(W.arrayLength(input)), function* () {
      yield* W.assign(value, input.at(gid.x))
    })
    yield* W.assign(scratch.at(lid), value)
    yield* W.workgroupBarrier
    const stride = yield* W.var("stride", W.u32(128))
    yield* W.while(stride.gt(0), function* () {
      yield* W.if(lid.lt(stride), function* () {
        yield* W.compound(scratch.at(lid), "+=", scratch.at(lid.add(stride)))
      })
      yield* W.workgroupBarrier
      yield* W.compound(stride, ">>=", 1)
    })
    yield* W.if(lid.eq(0), function* () {
      yield* W.assign(partials.at(wid.x), scratch.at(0))
    })
  }
)

const source = Effect.map(W.compile("reduce", [reduceSum]), W.print)
```

It covers what compute kernels need:

- **Types**: scalars, vectors, square `f32` matrices, fixed and runtime-sized arrays, structures (`W.struct` gives a constructor and typed members) and atomics.
- **Declarations**: `constant`, `override` (pipeline constants), `workgroup` and `privateVar` variables, `uniform` and `storage` bindings numbered by `group`, functions (`fn`) and `compute` entries with their built-ins and a checked workgroup size.
- **Statements**: `let`, `var`, assignment and compound assignment, `if` (with `else if`), `switch`, `for`, `while`, `loop`, `break`, `continue`, `return`, and the `workgroupBarrier`, `storageBarrier` and `textureBarrier` barriers.
- **Built-ins**: the numeric, vector and matrix functions, `select`, `arrayLength`, `bitcast`, bit operations, packing, the atomics (`atomicAdd`, `atomicCompareExchangeWeak`, …) and `workgroupUniformLoad`.
- **Indirect dispatch**: `DispatchIndirectArgs` is the `{ x, y, z }` structure `dispatchWorkgroupsIndirect` reads.
- **Layout**: `layout(type)` gives a host-shareable type's size, alignment, array stride and member offsets by WGSL's rules, so a buffer can be written to match.

Misuse is refused when it happens or when linking: an operator between mismatched types, assigning to a `let`, read-only storage holding atomics, a body that gives the wrong type or doesn't return, a local shadowing a module-scope name it uses, two declarations with one name, two bindings in one slot, and recursion. Errors are `BuilderError`s with where and why.

Not yet covered: vertex and fragment stages, textures and samplers, and `f16`.

## Kernels

WebGPU compute kernels built with `Builder`, for effect-ext's backend-neutral `Kernel` descriptions and a few specialised passes. They take effect-ext's kernels as structural data, so they don't need effect-ext; only `WebGpuBackend` does.

| Module           | What it gives you                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| `Kernel`         | `plan(kernel, inputs, output)`: the WGSL source, entry point, workgroups to dispatch and uniform words for a kernel |
| `Philox`         | The Philox4x32-10 fills, matching effect-ext's `Random.keyedPhilox`, and their `Params` uniform                     |
| `Matmul`         | Tiled `f32` matrix multiplication with 16 × 16 tiles in workgroup memory                                            |
| `PointTransform` | One `Matrix4` applied to many packed `[x, y, z]` points, dividing by `w` as three.js does                           |
| `RadixSort`      | A stable LSD radix sort of `u32` keys with `u32` values: count, scan and scatter kernels per 4-bit pass             |

Each module is specialised on its kernel's dtypes and shapes, so a backend can cache pipelines by source. Bindings are all in group 0: inputs at 0, 1, … and the output after them; Philox binds its `Params` uniform at 0 and the output at 1.

- **Element-wise** `Unary` and `Binary` kernels broadcast as NumPy does. Comparisons write `bool`, one byte per element, packed four to a `u32` word. `expm1`, `log1p` and `log10` are computed from WGSL's `exp`, `log` and `log2`.
- **Reductions** and **scans** run one invocation per output run (per element of the remaining axes), looping along the axis.
- **Histograms** count with `atomicAdd` into zeroed `u32` bins, over `[min, max]` with `max` in the last bin; NaN and out-of-range values are dropped.
- Inputs are `f32`, `i32` or `u32`. WebGPU has no `f64`, so a kernel that reads or writes one fails with `UnsupportedKernel`, as does an unknown op.

## Physics

GPU counterparts of effect-physics's broad phase and XPBD solver. Like the kernels, they take effect-physics's data structurally, so this package doesn't depend on it.

| Module        | What it gives you                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `SpatialHash` | `count`, `scan`, `fill` and `collect` kernels: the overlapping pairs among many boxes, the same pairs as `Broadphase.spatialHash` |
| `Xpbd`        | `kernel`, one invocation per world stepping it a frame in substeps, and `pack` / `unpack` between `Xpbd.World`s and its buffers   |

`Xpbd` is for many independent worlds at once (a crowd of ragdolls, or many trials of one scene), not one large world: each invocation solves its world's constraints in the CPU solver's order, so a GPU frame agrees with `Xpbd.step` up to `f32` rounding. It solves joints (muscles, hinges, cones), distance constraints, drives and ground contact with friction and rolling friction; `pack` refuses a world with collisions between its bodies turned on.

```ts
import * as Xpbd from "@thomasfosterau/effect-codegen-wgsl/Xpbd"

const packed = Xpbd.pack(worlds) // write each buffer to the binding of the same name
// Params: { h: dt / substeps, substeps, worlds: packed.count }; dispatch Xpbd.workgroups(packed.count)
Xpbd.unpack(bodiesReadBack, worlds) // positions, orientations and velocities back into the worlds
```

## WebGPU backend

`WebGpuBackend` runs effect-ext's kernels on WebGPU as an effect-ext `ComputeBackend`, through the WebGPU services in `@thomasfosterau/effect-platform-worker-shared`. Both are optional peers that only this module imports, so it isn't re-exported from the package index: import `@thomasfosterau/effect-codegen-wgsl/WebGpuBackend`.

```ts
import * as WebGpuBackend from "@thomasfosterau/effect-codegen-wgsl/WebGpuBackend"
import * as ComputeBackend from "@thomasfosterau/effect-ext/ComputeBackend"
import * as Kernel from "@thomasfosterau/effect-ext/Kernel"
import * as Gpu from "@thomasfosterau/effect-platform-worker-shared/Gpu"

// Sums `xs` on the GPU.
const total = ComputeBackend.compute(Kernel.reduce("sum"), [xs]).pipe(
  Effect.provide(WebGpuBackend.layer.pipe(Layer.provide(Gpu.layer())))
)
```

- Arrays stay in device buffers between runs; use the backend's `upload`, `allocate`, `run` and `download` to chain kernels without reading back.
- It holds `f32`, `i32`, `u32` and `bool` arrays (bools one byte each), and refuses any other dtype with a `ComputeError`. Run effect-ext's `ComputeConformance.verify({ dtypes: ["f32", "i32", "u32", "bool"] })` on a device to compare it with the CPU backend.
- Each kernel's plan and pipeline are cached for the backend's life, the pipeline by its WGSL source.
- A shader, pipeline, buffer or lost-device failure is a `ComputeError`; an output of the wrong signature, or an array from another backend, is a defect.

## Testing

The tests validate printed shaders with [naga](https://github.com/gfx-rs/wgpu/tree/trunk/naga): `cargo install naga-cli` (CI pins the version in its workflow). Without it, validation is skipped locally; with `CI` set it is required. Point `NAGA` at the binary if it isn't on your `PATH` or in `~/.cargo/bin`. naga's parser is more lenient than the specification about mixing operators, so the parenthesisation rules are checked by snapshot tests rather than by naga.
