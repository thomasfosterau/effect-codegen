// An end-to-end example: a small but realistic file, built as a tree,
// printed, snapshotted, parsed with rustfmt and type-checked with rustc.
import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Option from "effect/Option"
import { bound, generic, id, int, lt, path, ty, variable } from "./support/build.ts"
import { describeRustc, compileErrors } from "./support/rustc.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const docs = (text: string) => new Trivia.Trivia({ leading: [new Trivia.DocComment({ text })], trailing: [] })
const str = (value: string) => new Ast.ExprLit({ lit: new Ast.LitStr({ value: new Literal.StringLiteral({ value }) }) })
const derive = (tokens: string) => new Ast.Attribute({ meta: new Ast.MetaList({ path: path("derive"), tokens }) })
const ref = (elem: Ast.Type) => new Ast.TypeReference({ mutable: false, elem })
const call = (func: Ast.Expr, ...args: ReadonlyArray<Ast.Expr>) => new Ast.ExprCall({ func, args })
const method = (receiver: Ast.Expr, name: string, ...args: ReadonlyArray<Ast.Expr>) =>
  new Ast.ExprMethodCall({ receiver, method: id(name), args })
const field = (base: Ast.Expr, name: string) => new Ast.ExprField({ base, member: id(name) })
const self = variable("self")
const block = (...stmts: ReadonlyArray<Ast.Stmt>) => new Ast.Block({ stmts })
const tail = (expr: Ast.Expr) => new Ast.StmtExpr({ expr, semi: false })
const bind = (name: string) => new Ast.PatIdent({ ident: id(name) })
const param = (name: string, target: Ast.Type) => new Ast.PatType({ pat: bind(name), ty: target })
const sig = (
  name: string,
  inputs: ReadonlyArray<Ast.FnArg>,
  extra: { readonly output?: Ast.Type; readonly generics?: Ast.Generics } = {}
) => new Ast.Signature({ ident: id(name), inputs, ...extra })
const pub = "pub" as const
const f64 = ty("f64")
const figureTy = ty("Shape")

const figureEnum = new Ast.ItemEnum({
  attrs: [derive("Debug, Clone, Copy, PartialEq")],
  vis: pub,
  ident: id("Shape"),
  variants: [
    new Ast.Variant({
      ident: id("Circle"),
      fields: new Ast.FieldsNamed({ named: [new Ast.Field({ ident: id("radius"), ty: f64 })] }),
      trivia: docs("A circle around the origin.")
    }),
    new Ast.Variant({
      ident: id("Rect"),
      fields: new Ast.FieldsUnnamed({ unnamed: [new Ast.TupleField({ ty: f64 }), new Ast.TupleField({ ty: f64 })] })
    }),
    new Ast.Variant({ ident: id("Point"), fields: new Ast.FieldsUnit() })
  ],
  trivia: docs("A shape in the plane.")
})

const area = new Ast.TraitItemFn({
  sig: sig("area", [new Ast.RefReceiver({})], { output: f64 }),
  trivia: docs("The area, in square units.")
})
const describeFn = new Ast.TraitItemFn({
  sig: sig("describe", [new Ast.RefReceiver({})], { output: ty("String") }),
  default: block(
    tail(
      new Ast.ExprMacro({
        mac: new Ast.Macro({ path: path("format"), delimiter: "paren", tokens: '"area {:.2}", self.area()' })
      })
    )
  )
})
const measured = new Ast.ItemTrait({
  vis: pub,
  ident: id("Measured"),
  supertraits: [bound("std", "fmt", "Debug")],
  items: [area, describeFn]
})

const pi = new Ast.ExprPath({ path: path("std", "f64", "consts", "PI") })
const matchArea = new Ast.ExprMatch({
  expr: new Ast.ExprUnary({ op: "*", expr: self }),
  arms: [
    new Ast.Arm({
      pat: new Ast.PatStruct({
        path: path("Shape", "Circle"),
        fields: [new Ast.FieldPat({ member: id("radius"), pat: bind("radius") })]
      }),
      body: new Ast.ExprBinary({
        left: pi,
        op: "*",
        right: new Ast.ExprBinary({ left: variable("radius"), op: "*", right: variable("radius") })
      })
    }),
    new Ast.Arm({
      pat: new Ast.PatTupleStruct({ path: path("Shape", "Rect"), elems: [bind("w"), bind("h")] }),
      body: new Ast.ExprBinary({ left: variable("w"), op: "*", right: variable("h") })
    }),
    new Ast.Arm({
      pat: new Ast.PatPath({ path: path("Shape", "Point") }),
      body: new Ast.ExprLit({ lit: new Ast.LitFloat({ value: new Literal.FloatLiteral({ value: 0 }) }) })
    })
  ]
})
const implMeasured = new Ast.ItemImpl({
  trait: new Ast.ImplTrait({ path: path("Measured") }),
  selfTy: figureTy,
  items: [
    new Ast.ImplItemFn({ sig: sig("area", [new Ast.RefReceiver({})], { output: f64 }), block: block(tail(matchArea)) })
  ]
})

const tParam = new Ast.TypeParam({ ident: id("T"), bounds: [] })
const total = new Ast.ItemFn({
  vis: pub,
  sig: sig(
    "total_area",
    [
      param(
        "shapes",
        new Ast.TypeImplTrait({
          bounds: [bound(generic("IntoIterator", new Ast.AssocType({ ident: id("Item"), ty: ty("T") })))]
        })
      )
    ],
    {
      output: f64,
      generics: new Ast.Generics({
        params: [tParam],
        whereClause: [new Ast.PredicateType({ boundedTy: ty("T"), bounds: [bound("Measured")] })]
      })
    }
  ),
  block: block(
    tail(
      method(
        method(
          method(variable("shapes"), "into_iter"),
          "map",
          new Ast.ExprClosure({
            inputs: [new Ast.ClosureParam({ pat: bind("s") })],
            body: method(variable("s"), "area")
          })
        ),
        "sum"
      )
    )
  ),
  trivia: docs("Sums the area of every shape.")
})

const largest = new Ast.ItemFn({
  vis: pub,
  sig: sig("largest", [param("shapes", ref(new Ast.TypeSlice({ elem: figureTy })))], {
    output: ty(generic("Option", ref(figureTy)))
  }),
  block: block(
    new Ast.Local({
      pat: new Ast.PatIdent({ ident: id("best"), mutable: true }),
      ty: ty(generic("Option", ref(figureTy))),
      init: new Ast.LocalInit({ expr: variable("None") })
    }),
    new Ast.StmtExpr({
      expr: new Ast.ExprForLoop({
        pat: bind("shape"),
        expr: variable("shapes"),
        body: block(
          new Ast.StmtExpr({
            expr: new Ast.ExprIf({
              cond: new Ast.ExprBinary({
                left: new Ast.ExprLet({
                  pat: new Ast.PatTupleStruct({ path: path("Some"), elems: [bind("current")] }),
                  expr: variable("best")
                }),
                op: "&&",
                right: new Ast.ExprBinary({
                  left: method(variable("current"), "area"),
                  op: ">=",
                  right: method(variable("shape"), "area")
                })
              }),
              thenBranch: block(new Ast.StmtExpr({ expr: new Ast.ExprContinue({}), semi: true }))
            }),
            semi: false
          }),
          new Ast.StmtExpr({
            expr: new Ast.ExprAssign({ left: variable("best"), right: call(variable("Some"), variable("shape")) }),
            semi: true
          })
        )
      }),
      semi: false
    }),
    tail(variable("best"))
  )
})

const unit = new Ast.ItemConst({
  vis: pub,
  ident: id("UNIT"),
  ty: figureTy,
  expr: new Ast.ExprStruct({
    path: path("Shape", "Circle"),
    fields: [
      new Ast.FieldValue({
        member: id("radius"),
        expr: new Ast.ExprLit({ lit: new Ast.LitFloat({ value: new Literal.FloatLiteral({ value: 1 }) }) })
      })
    ]
  })
})

const counter = new Ast.ItemStruct({
  attrs: [derive("Debug, Default")],
  vis: pub,
  ident: id("Counter"),
  generics: new Ast.Generics({ params: [new Ast.LifetimeParam({ lifetime: lt("a"), bounds: [] })], whereClause: [] }),
  fields: new Ast.FieldsNamed({
    named: [
      new Ast.Field({
        vis: pub,
        ident: id("label"),
        ty: new Ast.TypeReference({ lifetime: lt("a"), mutable: false, elem: ty("str") }),
        trivia: docs("What is counted.")
      }),
      new Ast.Field({ ident: id("count"), ty: ty("usize") })
    ]
  })
})
const counterImpl = new Ast.ItemImpl({
  generics: new Ast.Generics({ params: [new Ast.LifetimeParam({ lifetime: lt("a"), bounds: [] })], whereClause: [] }),
  selfTy: ty(generic("Counter", lt("a"))),
  items: [
    new Ast.ImplItemConst({ vis: pub, ident: id("START"), ty: ty("usize"), expr: int(0n) }),
    new Ast.ImplItemFn({
      vis: pub,
      sig: sig("new", [param("label", new Ast.TypeReference({ lifetime: lt("a"), mutable: false, elem: ty("str") }))], {
        output: ty("Self")
      }),
      block: block(
        tail(
          new Ast.ExprStruct({
            path: path("Self"),
            fields: [
              new Ast.FieldValue({ member: id("label"), expr: variable("label") }),
              new Ast.FieldValue({ member: id("count"), expr: variable("Self", "START") })
            ]
          })
        )
      )
    }),
    new Ast.ImplItemFn({
      vis: pub,
      sig: sig("tick", [new Ast.RefReceiver({ mutable: true })], { output: ty("usize") }),
      block: block(
        new Ast.StmtExpr({
          expr: new Ast.ExprBinary({ left: field(self, "count"), op: "+=", right: int(1n) }),
          semi: true
        }),
        tail(field(self, "count"))
      )
    })
  ]
})

const helpers = new Ast.ItemMod({
  vis: "pub(crate)",
  ident: id("helpers"),
  content: [
    new Ast.ItemUse({ tree: new Ast.UsePath({ ident: "super", tree: new Ast.UseName({ ident: id("Shape") }) }) }),
    new Ast.ItemFn({
      vis: "pub(crate)",
      sig: sig("square", [param("side", f64)], { output: figureTy }),
      block: block(tail(call(variable("Shape", "Rect"), variable("side"), variable("side"))))
    })
  ]
})

const file = new Ast.File({
  docs: "Shapes and their areas.\n\nGenerated: do not edit.",
  attrs: [new Ast.Attribute({ inner: true, meta: new Ast.MetaList({ path: path("allow"), tokens: "dead_code" }) })],
  items: [
    new Ast.ItemUse({
      tree: new Ast.UsePath({
        ident: id("std"),
        tree: new Ast.UsePath({
          ident: id("fmt"),
          tree: new Ast.UseGroup({
            items: [new Ast.UseName({ ident: "self" }), new Ast.UseName({ ident: id("Display") })]
          })
        })
      })
    }),
    new Ast.ItemUse({
      tree: new Ast.UsePath({
        ident: id("std"),
        tree: new Ast.UsePath({
          ident: id("collections"),
          tree: new Ast.UseRename({ ident: id("HashMap"), rename: id("Map") })
        })
      })
    }),
    figureEnum,
    measured,
    implMeasured,
    new Ast.ItemImpl({
      trait: new Ast.ImplTrait({ path: path("Display") }),
      selfTy: figureTy,
      items: [
        new Ast.ImplItemFn({
          sig: sig(
            "fmt",
            [
              new Ast.RefReceiver({}),
              param("f", new Ast.TypeReference({ mutable: true, elem: ty("fmt", generic("Formatter", lt("_"))) }))
            ],
            { output: ty("fmt", "Result") }
          ),
          block: block(
            tail(
              new Ast.ExprMacro({
                mac: new Ast.Macro({ path: path("write"), delimiter: "paren", tokens: 'f, "{:?}", self' })
              })
            )
          )
        })
      ]
    }),
    total,
    largest,
    unit,
    new Ast.ItemStatic({
      ident: id("NAMES"),
      ty: ref(new Ast.TypeSlice({ elem: ref(ty("str")) })),
      expr: new Ast.ExprReference({
        mutable: false,
        expr: new Ast.ExprArray({ elems: [str("circle"), str("rect"), str("point")] })
      })
    }),
    new Ast.ItemType({ vis: pub, ident: id("Registry"), ty: ty(generic("Map", ty("String"), figureTy)) }),
    counter,
    counterImpl,
    helpers,
    new Ast.ItemMacro({
      ident: id("square"),
      mac: new Ast.Macro({
        path: path("macro_rules"),
        delimiter: "brace",
        tokens: "($side:expr) => { helpers::square($side) };"
      })
    })
  ]
})

const printed = SourceFile.print(SourceFile.make({ path: "shapes.rs", content: RustPrinter.file(file) }), {
  indentWidth: 4,
  width: 100
})

describe("Printer.file", () => {
  it("prints a whole file", async (ctx) => {
    await ctx.expect(printed).toMatchFileSnapshot("__snapshots__/shapes.rs")
  })

  it("prints an empty file as nothing", () => {
    expect(
      SourceFile.print(SourceFile.make({ path: "empty.rs", content: RustPrinter.file(new Ast.File({ items: [] })) }))
    ).toBe("")
  })
})

describeRust("file syntax", () => {
  it("prints a file rustc parses", async () => {
    expect(await parseErrors(printed)).toEqual(Option.none())
  })
})

describeRustc("file types", () => {
  it("prints a file rustc type-checks", async () => {
    expect(await compileErrors(printed)).toEqual(Option.none())
  })
})
