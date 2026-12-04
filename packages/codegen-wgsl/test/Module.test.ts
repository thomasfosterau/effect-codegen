import { describe, expect, it } from "@effect/vitest"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import * as Declaration from "@thomasfosterau/effect-codegen-wgsl/Declaration"
import { bin, call, float, id, ident, int, printDeclaration, printModule, scalar, vec } from "./build.ts"
import { hasValidator, invalid } from "./validate.ts"

const value = (name: Declaration.ValueAttributeName, at: bigint) =>
  new Declaration.ValueAttribute({ name, value: int(at) })
const flag = (name: Declaration.FlagAttributeName) => new Declaration.FlagAttribute({ name })
const builtin = (name: Declaration.BuiltinValue) => new Declaration.Builtin({ value: name })
const member = (name: string, type: Ast.Type, attributes: ReadonlyArray<Declaration.Attribute> = []) =>
  new Declaration.StructMember({ attributes, name: id(name), type })
const param = (name: string, type: Ast.Type, attributes: ReadonlyArray<Declaration.Attribute> = []) =>
  new Declaration.Param({ attributes, name: id(name), type })
const field = (base: Ast.Expression, name: string) => new Ast.Member({ base, member: id(name) })
const typeName = (name: string) => new Ast.TypeName({ name: id(name) })
const vec4f = vec(4, "f32")

// A vertex and a fragment shader sharing an interface structure and a uniform.
const render = new Declaration.Module({
  directives: [
    new Declaration.Enable({ extensions: [id("f16")] }),
    new Declaration.Diagnostic({
      control: new Declaration.DiagnosticControl({ severity: "off", rule: id("derivative_uniformity") })
    })
  ],
  declarations: [
    new Declaration.Struct({
      name: id("Varyings"),
      members: [
        member("position", vec4f, [builtin("position")]),
        member("color", vec4f, [value("location", 0n)]),
        member("layer", scalar("u32"), [value("location", 1n), new Declaration.Interpolate({ type: "flat" })])
      ],
      trivia: new Trivia.Trivia({
        leading: [new Trivia.DocComment({ text: "Passed from vertex to fragment." })],
        trailing: []
      })
    }),
    new Declaration.Struct({
      name: id("Globals"),
      members: [member("tint", vec4f), member("scale", scalar("f32"), [value("align", 16n)])]
    }),
    new Declaration.GlobalVar({
      attributes: [value("group", 0n), value("binding", 0n)],
      name: id("globals"),
      addressSpace: "uniform",
      type: typeName("Globals")
    }),
    new Declaration.GlobalVar({
      attributes: [value("group", 0n), value("binding", 1n)],
      name: id("albedo"),
      type: new Ast.SampledTexture({ dimension: "2d", sampled: "f32" })
    }),
    new Declaration.GlobalVar({
      attributes: [value("group", 0n), value("binding", 2n)],
      name: id("linear"),
      type: new Ast.Sampler({ comparison: false })
    }),
    new Ast.Const({
      name: id("corners"),
      value: new Ast.Construct({
        type: new Ast.ArrayType({ element: vec(2, "f32"), count: int(3n) }),
        args: [
          new Ast.Construct({ type: vec(2, "f32"), args: [float(-1), float(-1)] }),
          new Ast.Construct({ type: vec(2, "f32"), args: [float(3), float(-1)] }),
          new Ast.Construct({ type: vec(2, "f32"), args: [float(-1), float(3)] })
        ]
      })
    }),
    new Declaration.Fn({
      attributes: [flag("vertex")],
      name: id("vs_main"),
      params: [
        param("index", scalar("u32"), [builtin("vertex_index")]),
        param("instance", scalar("u32"), [builtin("instance_index")])
      ],
      returns: new Declaration.ReturnType({ type: typeName("Varyings") }),
      body: [
        new Ast.Var({ name: id("out"), type: typeName("Varyings") }),
        new Ast.Let({ name: id("corner"), value: new Ast.Index({ base: ident("corners"), index: ident("index") }) }),
        new Ast.Assign({
          target: field(ident("out"), "position"),
          op: "=",
          value: new Ast.Construct({
            type: vec4f,
            args: [bin("*", ident("corner"), field(ident("globals"), "scale")), float(0), float(1)]
          })
        }),
        new Ast.Assign({ target: field(ident("out"), "color"), op: "=", value: field(ident("globals"), "tint") }),
        new Ast.Assign({ target: field(ident("out"), "layer"), op: "=", value: ident("instance") }),
        new Ast.Return({ value: ident("out") })
      ]
    }),
    new Declaration.Fn({
      attributes: [flag("fragment")],
      name: id("fs_main"),
      params: [param("in", typeName("Varyings"))],
      returns: new Declaration.ReturnType({ attributes: [value("location", 0n)], type: vec4f }),
      body: [
        new Ast.Let({
          name: id("uv"),
          value: bin("*", field(field(ident("in"), "position"), "xy"), float(0.5, "f"))
        }),
        new Ast.Return({
          value: bin(
            "*",
            call("textureSample", ident("albedo"), ident("linear"), ident("uv")),
            field(ident("in"), "color")
          )
        })
      ]
    })
  ]
})

// A compute shader with an override, an alias, a const_assert and a storage
// buffer, summing each workgroup's slice in shared memory.
const compute = new Declaration.Module({
  directives: [],
  declarations: [
    new Declaration.Override({
      attributes: [value("id", 0n)],
      name: id("block"),
      type: scalar("u32"),
      value: int(64n, "u")
    }),
    new Declaration.Alias({ name: id("Values"), type: new Ast.ArrayType({ element: scalar("f32") }) }),
    new Ast.Const({ name: id("lanes"), value: int(4n, "u") }),
    new Ast.ConstAssert({ condition: bin("==", bin("%", ident("lanes"), int(2n, "u")), int(0n, "u")) }),
    new Declaration.GlobalVar({
      attributes: [value("group", 0n), value("binding", 0n)],
      name: id("values"),
      addressSpace: "storage",
      access: "read_write",
      type: typeName("Values")
    }),
    new Declaration.GlobalVar({
      name: id("partial"),
      addressSpace: "workgroup",
      type: new Ast.ArrayType({ element: scalar("f32"), count: int(64n) })
    }),
    new Declaration.GlobalVar({ name: id("calls"), addressSpace: "private", value: int(0n, "u") }),
    new Declaration.Fn({
      attributes: [flag("must_use")],
      name: id("square"),
      params: [param("x", scalar("f32"))],
      returns: new Declaration.ReturnType({ type: scalar("f32") }),
      body: [new Ast.Return({ value: bin("*", ident("x"), ident("x")) })]
    }),
    new Declaration.Fn({
      attributes: [flag("compute"), new Declaration.WorkgroupSize({ x: int(64n) })],
      name: id("main"),
      params: [
        param("global", vec(3, "u32"), [builtin("global_invocation_id")]),
        param("local", scalar("u32"), [builtin("local_invocation_index")])
      ],
      body: [
        new Ast.Assign({
          target: new Ast.Index({ base: ident("partial"), index: ident("local") }),
          op: "=",
          value: call("square", new Ast.Index({ base: ident("values"), index: field(ident("global"), "x") }))
        }),
        new Ast.CallStatement({ call: call("workgroupBarrier") }),
        new Ast.If({
          condition: bin("==", ident("local"), int(0n, "u")),
          body: [
            new Ast.Var({ name: id("sum"), value: float(0, "f") }),
            new Ast.For({
              init: new Ast.Var({ name: id("i"), value: int(0n, "u") }),
              condition: bin("<", ident("i"), int(64n, "u")),
              update: new Ast.Increment({ target: ident("i") }),
              body: [
                new Ast.Assign({
                  target: ident("sum"),
                  op: "+=",
                  value: new Ast.Index({ base: ident("partial"), index: ident("i") })
                })
              ]
            }),
            new Ast.Assign({
              target: new Ast.Index({ base: ident("values"), index: field(ident("global"), "x") }),
              op: "=",
              value: ident("sum")
            })
          ]
        })
      ]
    })
  ]
})

// Every remaining attribute and directive, in places where they are valid.
const attributes = new Declaration.Module({
  directives: [
    new Declaration.Enable({ extensions: [id("f16"), id("dual_source_blending")] }),
    new Declaration.Requires({ features: [id("readonly_and_readwrite_storage_textures")] }),
    new Declaration.Diagnostic({
      control: new Declaration.DiagnosticControl({
        severity: "warning",
        namespace: id("chromium"),
        rule: id("unreachable_code")
      })
    })
  ],
  declarations: [
    new Declaration.Struct({
      name: id("Padded"),
      members: [member("value", scalar("f32"), [value("size", 16n)])]
    }),
    new Declaration.GlobalVar({
      attributes: [value("group", 0n), value("binding", 0n)],
      name: id("padded"),
      addressSpace: "uniform",
      type: typeName("Padded")
    }),
    new Declaration.Struct({
      name: id("Shaded"),
      members: [
        member("position", vec4f, [builtin("position"), flag("invariant")]),
        member("weight", scalar("f32"), [
          value("location", 0n),
          new Declaration.Interpolate({ type: "perspective", sampling: "centroid" })
        ])
      ]
    }),
    new Declaration.Struct({
      name: id("Blended"),
      members: [
        member("color", vec4f, [value("location", 0n), value("blend_src", 0n)]),
        member("blend", vec4f, [value("location", 0n), value("blend_src", 1n)])
      ]
    }),
    new Declaration.Fn({
      attributes: [flag("vertex")],
      name: id("vs"),
      params: [],
      returns: new Declaration.ReturnType({ type: typeName("Shaded") }),
      body: [
        new Ast.Return({
          value: new Ast.Construct({
            type: typeName("Shaded"),
            args: [new Ast.Construct({ type: vec4f, args: [] }), float(1)]
          })
        })
      ]
    }),
    new Declaration.Fn({
      attributes: [flag("fragment")],
      name: id("fs"),
      params: [param("in", typeName("Shaded"))],
      returns: new Declaration.ReturnType({ type: typeName("Blended") }),
      body: [
        new Ast.Let({
          name: id("c"),
          value: new Ast.Construct({ type: vec4f, args: [field(ident("padded"), "value")] })
        }),
        new Ast.Return({
          value: new Ast.Construct({
            type: typeName("Blended"),
            args: [ident("c"), bin("*", ident("c"), field(ident("in"), "weight"))]
          })
        })
      ]
    }),
    new Declaration.Fn({
      attributes: [
        new Declaration.DiagnosticAttribute({
          control: new Declaration.DiagnosticControl({ severity: "info", rule: id("subgroup_uniformity") })
        }),
        flag("compute"),
        new Declaration.WorkgroupSize({ x: int(8n), y: int(8n), z: bin("+", int(1n), int(0n)) })
      ],
      name: id("cs"),
      params: [],
      body: []
    })
  ]
})

describe("modules", () => {
  it("print a vertex and fragment shader", () => {
    expect(printModule(render)).toMatchInlineSnapshot(`
      "enable f16;
      diagnostic(off, derivative_uniformity);

      // Passed from vertex to fragment.
      struct Varyings {
          @builtin(position) position: vec4<f32>,
          @location(0) color: vec4<f32>,
          @location(1) @interpolate(flat) layer: u32,
      }

      struct Globals {
          tint: vec4<f32>,
          @align(16) scale: f32,
      }

      @group(0) @binding(0) var<uniform> globals: Globals;

      @group(0) @binding(1) var albedo: texture_2d<f32>;

      @group(0) @binding(2) var linear: sampler;

      const corners = array<vec2<f32>, 3>(
          vec2<f32>(-1.0, -1.0),
          vec2<f32>(3.0, -1.0),
          vec2<f32>(-1.0, 3.0),
      );

      @vertex
      fn vs_main(
          @builtin(vertex_index) index: u32,
          @builtin(instance_index) instance: u32,
      ) -> Varyings {
          var out: Varyings;
          let corner = corners[index];
          out.position = vec4<f32>(corner * globals.scale, 0.0, 1.0);
          out.color = globals.tint;
          out.layer = instance;
          return out;
      }

      @fragment
      fn fs_main(in: Varyings) -> @location(0) vec4<f32> {
          let uv = in.position.xy * 0.5f;
          return textureSample(albedo, linear, uv) * in.color;
      }
      "
    `)
  })

  it("print a compute shader", () => {
    expect(printModule(compute)).toMatchInlineSnapshot(`
      "@id(0) override block: u32 = 64u;

      alias Values = array<f32>;

      const lanes = 4u;

      const_assert lanes % 2u == 0u;

      @group(0) @binding(0) var<storage, read_write> values: Values;

      var<workgroup> partial: array<f32, 64>;

      var<private> calls = 0u;

      @must_use
      fn square(x: f32) -> f32 {
          return x * x;
      }

      @compute @workgroup_size(64)
      fn main(
          @builtin(global_invocation_id) global: vec3<u32>,
          @builtin(local_invocation_index) local: u32,
      ) {
          partial[local] = square(values[global.x]);
          workgroupBarrier();
          if local == 0u {
              var sum = 0.0f;
              for (var i = 0u; i < 64u; i++) {
                  sum += partial[i];
              }
              values[global.x] = sum;
          }
      }
      "
    `)
  })

  it.skipIf(!hasValidator)("print as valid WGSL", () => {
    expect(invalid([printModule(render), printModule(compute), printModule(attributes)])).toEqual([])
  })

  it("print the rest of the attributes and directives", () => {
    expect(printModule(attributes)).toMatchInlineSnapshot(`
      "enable f16, dual_source_blending;
      requires readonly_and_readwrite_storage_textures;
      diagnostic(warning, chromium.unreachable_code);

      struct Padded {
          @size(16) value: f32,
      }

      @group(0) @binding(0) var<uniform> padded: Padded;

      struct Shaded {
          @builtin(position) @invariant position: vec4<f32>,
          @location(0) @interpolate(perspective, centroid) weight: f32,
      }

      struct Blended {
          @location(0) @blend_src(0) color: vec4<f32>,
          @location(0) @blend_src(1) blend: vec4<f32>,
      }

      @vertex
      fn vs() -> Shaded {
          return Shaded(vec4<f32>(), 1.0);
      }

      @fragment
      fn fs(in: Shaded) -> Blended {
          let c = vec4<f32>(padded.value);
          return Blended(c, c * in.weight);
      }

      @diagnostic(info, subgroup_uniformity) @compute @workgroup_size(8, 8, 1 + 0)
      fn cs() {}
      "
    `)
  })

  it("break long parameter lists one per line", () => {
    const long = new Declaration.Fn({
      name: id("blend"),
      params: [param("source", vec4f), param("destination", vec4f), param("factor", scalar("f32"))],
      returns: new Declaration.ReturnType({ type: vec4f }),
      body: [new Ast.Return({ value: call("mix", ident("destination"), ident("source"), ident("factor")) })]
    })
    expect(printDeclaration(long, 60)).toMatchInlineSnapshot(`
      "fn blend(
          source: vec4<f32>,
          destination: vec4<f32>,
          factor: f32,
      ) -> vec4<f32> {
          return mix(destination, source, factor);
      }"
    `)
  })

  it("can't build variables with access modes outside storage, or without a type or value", () => {
    expect(
      () => new Declaration.GlobalVar({ name: id("x"), addressSpace: "uniform", access: "read", type: scalar("f32") })
    ).toThrow("Schema validation failed")
    expect(() => new Declaration.GlobalVar({ name: id("x"), addressSpace: "private" })).toThrow(
      "Schema validation failed"
    )
    expect(() => new Declaration.Override({ name: id("x") })).toThrow("Schema validation failed")
  })
})
