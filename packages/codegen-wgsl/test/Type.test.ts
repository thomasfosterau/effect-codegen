import { describe, expect, it } from "@effect/vitest"
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import { bin, id, ident, int, printType, scalar, vec } from "./build.ts"
import { hasValidator, invalid } from "./validate.ts"

// Each type with a declaration it is valid in, since some types (handles,
// pointers, runtime-sized arrays) are only allowed in some places.
const cases: ReadonlyArray<readonly [Ast.Type, (type: string) => string]> = [
  [scalar("bool"), (t) => `var<private> x: ${t};`],
  [scalar("i32"), (t) => `var<private> x: ${t};`],
  [scalar("u32"), (t) => `var<private> x: ${t};`],
  [scalar("f32"), (t) => `var<private> x: ${t};`],
  [scalar("f16"), (t) => `enable f16;\nvar<private> x: ${t};`],
  [vec(3, "f32"), (t) => `var<private> x: ${t};`],
  [vec(2, "bool"), (t) => `var<private> x: ${t};`],
  [new Ast.Matrix({ columns: 4, rows: 3, component: "f32" }), (t) => `var<private> x: ${t};`],
  [new Ast.Matrix({ columns: 2, rows: 2, component: "f16" }), (t) => `enable f16;\nvar<private> x: ${t};`],
  [new Ast.Atomic({ component: "u32" }), (t) => `var<workgroup> x: ${t};`],
  [new Ast.ArrayType({ element: vec(4, "f32"), count: int(8n) }), (t) => `var<private> x: ${t};`],
  [new Ast.ArrayType({ element: scalar("u32") }), (t) => `@group(0) @binding(0) var<storage, read_write> x: ${t};`],
  [
    new Ast.ArrayType({ element: scalar("f32"), count: bin(">>", ident("N"), int(1n)) }),
    (t) => `const N = 8u;\nvar<private> x: ${t};`
  ],
  [
    new Ast.ArrayType({ element: new Ast.ArrayType({ element: scalar("i32"), count: int(2n) }), count: int(3n) }),
    (t) => `var<private> x: ${t};`
  ],
  [new Ast.Pointer({ addressSpace: "function", store: scalar("i32") }), (t) => `fn f(p: ${t}) {}`],
  [
    new Ast.Pointer({
      addressSpace: "storage",
      store: new Ast.ArrayType({ element: scalar("u32") }),
      access: "read_write"
    }),
    (t) => `@group(0) @binding(0) var<storage, read_write> x: array<u32>;\nfn f() { let p: ${t} = &x; }`
  ],
  [new Ast.Sampler({ comparison: false }), (t) => `@group(0) @binding(0) var x: ${t};`],
  [new Ast.Sampler({ comparison: true }), (t) => `@group(0) @binding(0) var x: ${t};`],
  [new Ast.SampledTexture({ dimension: "2d_array", sampled: "f32" }), (t) => `@group(0) @binding(0) var x: ${t};`],
  [new Ast.SampledTexture({ dimension: "cube", sampled: "u32" }), (t) => `@group(0) @binding(0) var x: ${t};`],
  [new Ast.MultisampledTexture({ sampled: "i32" }), (t) => `@group(0) @binding(0) var x: ${t};`],
  [new Ast.DepthTexture({ dimension: "multisampled_2d" }), (t) => `@group(0) @binding(0) var x: ${t};`],
  [
    new Ast.StorageTexture({ dimension: "2d", format: "rgba8unorm", access: "write" }),
    (t) => `@group(0) @binding(0) var x: ${t};`
  ],
  [new Ast.ExternalTexture({}), (t) => `@group(0) @binding(0) var x: ${t};`],
  [new Ast.TypeName({ name: id("vec3f") }), (t) => `var<private> x: ${t};`]
]

describe("types", () => {
  it("print in WGSL's spelling", () => {
    expect(cases.map(([type]) => printType(type))).toMatchInlineSnapshot(`
      [
        "bool",
        "i32",
        "u32",
        "f32",
        "f16",
        "vec3<f32>",
        "vec2<bool>",
        "mat4x3<f32>",
        "mat2x2<f16>",
        "atomic<u32>",
        "array<vec4<f32>, 8>",
        "array<u32>",
        "array<f32, (N >> 1)>",
        "array<array<i32, 2>, 3>",
        "ptr<function, i32>",
        "ptr<storage, array<u32>, read_write>",
        "sampler",
        "sampler_comparison",
        "texture_2d_array<f32>",
        "texture_cube<u32>",
        "texture_multisampled_2d<i32>",
        "texture_depth_multisampled_2d",
        "texture_storage_2d<rgba8unorm, write>",
        "texture_external",
        "vec3f",
      ]
    `)
  })

  it.skipIf(!hasValidator)("print as valid WGSL", () => {
    expect(invalid(cases.map(([type, module]) => module(printType(type))))).toEqual([])
  })

  it("can't be built with an access mode outside the storage address space", () => {
    expect(() => new Ast.Pointer({ addressSpace: "function", store: scalar("i32"), access: "read" })).toThrow(
      "Schema validation failed"
    )
  })
})
