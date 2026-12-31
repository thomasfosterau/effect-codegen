import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { bound, id, int, lt, path, ty, variable } from "./support/build.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const print = (node: Ast.Item, width = 80) => Printer.print(RustPrinter.item(node), { width })

const unitTy = new Ast.TypeTuple({ elems: [] })
const empty = new Ast.Block({ stmts: [] })
const tParam = new Ast.TypeParam({ ident: id("T"), bounds: [] })
const whereClone = new Ast.Generics({
  params: [tParam],
  whereClause: [new Ast.PredicateType({ boundedTy: ty("T"), bounds: [bound("Clone")] })]
})
const sig = (name: string, inputs: ReadonlyArray<Ast.FnArg>) => new Ast.Signature({ ident: id(name), inputs })
const attr = (meta: Ast.Meta) => new Ast.Attribute({ meta })

const examples: ReadonlyArray<readonly [string, Ast.Item, string]> = [
  ["a unit struct", new Ast.ItemStruct({ ident: id("Marker"), fields: new Ast.FieldsUnit() }), "struct Marker;"],
  [
    "a tuple struct with a where clause",
    new Ast.ItemStruct({
      vis: "pub",
      ident: id("Wrap"),
      generics: whereClone,
      fields: new Ast.FieldsUnnamed({ unnamed: [new Ast.TupleField({ vis: "pub", ty: ty("T") })] })
    }),
    "pub struct Wrap<T>(pub T) where T: Clone;"
  ],
  [
    "a named struct with a where clause",
    new Ast.ItemStruct({
      ident: id("Named"),
      generics: whereClone,
      fields: new Ast.FieldsNamed({ named: [new Ast.Field({ ident: id("value"), ty: ty("T") })] })
    }),
    "struct Named<T>\nwhere\n  T: Clone,\n{\n  value: T,\n}"
  ],
  [
    "an empty struct",
    new Ast.ItemStruct({ ident: id("Empty"), fields: new Ast.FieldsNamed({ named: [] }) }),
    "struct Empty {}"
  ],
  [
    "an enum with discriminants",
    new Ast.ItemEnum({
      attrs: [attr(new Ast.MetaList({ path: path("repr"), tokens: "u8" }))],
      ident: id("Level"),
      variants: [
        new Ast.Variant({ ident: id("Low"), fields: new Ast.FieldsUnit(), discriminant: int(1n) }),
        new Ast.Variant({ ident: id("High"), fields: new Ast.FieldsUnit(), discriminant: int(9n) })
      ]
    }),
    "#[repr(u8)]\nenum Level {\n  Low = 1,\n  High = 9,\n}"
  ],
  ["an empty enum", new Ast.ItemEnum({ ident: id("Never"), variants: [] }), "enum Never {}"],
  [
    "every receiver",
    new Ast.ItemTrait({
      ident: id("Receivers"),
      supertraits: [],
      items: [
        new Ast.TraitItemFn({ sig: sig("a", [new Ast.Receiver({})]) }),
        new Ast.TraitItemFn({ sig: sig("b", [new Ast.Receiver({ mutable: true })]) }),
        new Ast.TraitItemFn({ sig: sig("c", [new Ast.RefReceiver({ lifetime: lt("a"), mutable: true })]) }),
        new Ast.TraitItemFn({ sig: sig("d", [new Ast.Receiver({ ty: ty("Box") })]) })
      ]
    }),
    "trait Receivers {\n  fn a(self);\n\n  fn b(mut self);\n\n  fn c(&'a mut self);\n\n  fn d(self: Box);\n}"
  ],
  [
    "associated items",
    new Ast.ItemTrait({
      vis: "pub",
      unsafety: true,
      ident: id("Store"),
      supertraits: [bound("Send"), lt("static")],
      items: [
        new Ast.TraitItemType({ ident: id("Key"), bounds: [bound("Eq"), bound("Hash")] }),
        new Ast.TraitItemType({ ident: id("Value"), bounds: [], default: ty("String") }),
        new Ast.TraitItemConst({ ident: id("CAPACITY"), ty: ty("usize"), default: int(16n) })
      ]
    }),
    "pub unsafe trait Store: Send + 'static {\n  type Key: Eq + Hash;\n  type Value = String;\n\n  const CAPACITY: usize = 16;\n}"
  ],
  [
    "an unsafe, negative and associated-type impl",
    new Ast.ItemImpl({
      unsafety: true,
      trait: new Ast.ImplTrait({ negative: true, path: path("Sync") }),
      selfTy: ty("Handle"),
      items: [
        new Ast.ImplItemType({ ident: id("Output"), ty: unitTy }),
        new Ast.ItemMacro({ mac: new Ast.Macro({ path: path("forward"), delimiter: "paren", tokens: "a, b" }) })
      ]
    }),
    "unsafe impl !Sync for Handle {\n  type Output = ();\n\n  forward!(a, b);\n}"
  ],
  [
    "an impl for a trait object",
    new Ast.ItemImpl({ selfTy: new Ast.TypeTraitObject({ bounds: [bound("Any"), bound("Send")] }), items: [] }),
    "impl (dyn Any + Send) {}"
  ],
  [
    "a module declaration",
    new Ast.ItemMod({ vis: new Ast.VisRestricted({ path: path("crate", "model") }), ident: id("model") }),
    "pub(in crate::model) mod model;"
  ],
  ["an empty module", new Ast.ItemMod({ ident: id("empty"), content: [] }), "mod empty {}"],
  [
    "use trees",
    new Ast.ItemUse({
      vis: "pub",
      leadingColon: true,
      tree: new Ast.UsePath({
        ident: id("core"),
        tree: new Ast.UseGroup({
          items: [
            new Ast.UseGlob(),
            new Ast.UseRename({ ident: id("fmt"), rename: "_" }),
            new Ast.UsePath({ ident: id("mem"), tree: new Ast.UseName({ ident: id("swap") }) })
          ]
        })
      })
    }),
    "pub use ::core::{*, fmt as _, mem::swap};"
  ],
  [
    "an unnamed const",
    new Ast.ItemConst({ ident: "_", ty: unitTy, expr: new Ast.ExprTuple({ elems: [] }) }),
    "const _: () = ();"
  ],
  [
    "a mutable static",
    new Ast.ItemStatic({ mutable: true, ident: id("COUNT"), ty: ty("u32"), expr: int(0n) }),
    "static mut COUNT: u32 = 0;"
  ],
  [
    "a generic type alias",
    new Ast.ItemType({
      ident: id("Id"),
      generics: new Ast.Generics({ params: [tParam], whereClause: [] }),
      ty: ty("T")
    }),
    "type Id<T> = T;"
  ],
  [
    "a function with every qualifier",
    new Ast.ItemFn({
      attrs: [
        new Ast.Attribute({ unsafety: true, meta: new Ast.MetaPath({ path: path("no_mangle") }) }),
        attr(new Ast.MetaPath({ path: path("inline") }))
      ],
      vis: "pub(crate)",
      sig: new Ast.Signature({
        constness: true,
        unsafety: true,
        abi: new Ast.LitStr({ value: new Literal.StringLiteral({ value: "C" }) }),
        ident: id("entry"),
        inputs: [
          new Ast.PatType({ pat: new Ast.PatOr({ cases: [new Ast.PatWild(), new Ast.PatWild()] }), ty: ty("u8") })
        ]
      }),
      block: empty
    }),
    '#[unsafe(no_mangle)]\n#[inline]\npub(crate) const unsafe extern "C" fn entry((_ | _): u8) {}'
  ],
  [
    "a nested item in a block",
    new Ast.ItemFn({
      sig: sig("outer", []),
      block: new Ast.Block({
        stmts: [
          new Ast.StmtItem({ item: new Ast.ItemFn({ sig: sig("inner", []), block: empty }) }),
          new Ast.StmtExpr({ expr: new Ast.ExprCall({ func: variable("inner"), args: [] }), semi: false })
        ]
      })
    }),
    "fn outer() {\n  fn inner() {}\n  inner()\n}"
  ],
  [
    "an attribute with a value",
    new Ast.ItemMod({
      attrs: [
        attr(
          new Ast.MetaNameValue({
            path: path("path"),
            value: new Ast.ExprLit({ lit: new Ast.LitStr({ value: new Literal.StringLiteral({ value: "gen.rs" }) }) })
          })
        )
      ],
      ident: id("generated")
    }),
    '#[path = "gen.rs"]\nmod generated;'
  ]
]

describe("Printer.item", () => {
  it.each(examples)("prints %s", (_, node, expected) => {
    expect(print(node)).toBe(expected)
  })

  it("breaks a long where clause and moves the body's brace", (ctx) => {
    const generics = new Ast.Generics({
      params: [tParam, new Ast.TypeParam({ ident: id("U"), bounds: [] })],
      whereClause: [
        new Ast.PredicateType({ boundedTy: ty("T"), bounds: [bound("Clone"), bound("Send"), bound("Sync")] }),
        new Ast.PredicateType({ boundedTy: ty("U"), bounds: [bound("Into"), lt("static")] })
      ]
    })
    ctx.expect(
      print(
        new Ast.ItemFn({ sig: new Ast.Signature({ ident: id("combine"), generics, inputs: [] }), block: empty }),
        40
      )
    ).toMatchInlineSnapshot(`
        "fn combine<T, U>()
        where
          T: Clone + Send + Sync,
          U: Into + 'static,
        {}"
      `)
  })
})

describeRust("item syntax", () => {
  it("prints items rustc parses", async () => {
    expect(await parseErrors(Array.map(examples, ([, node]) => print(node)).join("\n"))).toEqual(Option.none())
  })
})
