import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Option from "effect/Option"
import { bound, generic, id, int, lt, path, seg, ty, variable } from "./support/build.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const print = (node: Ast.Type, width?: number) => Printer.print(RustPrinter.type(node), { width: width ?? 80 })

const u8 = ty("u8")
const typePath = ty("T")
const ref = (elem: Ast.Type, options: { mutable?: boolean; lifetime?: Ast.Lifetime } = {}) =>
  new Ast.TypeReference({ elem, mutable: options.mutable ?? false, ...options })
const dyn = (...bounds: Array.NonEmptyReadonlyArray<Ast.TypeParamBound>) => new Ast.TypeTraitObject({ bounds })
const impl = (...bounds: Array.NonEmptyReadonlyArray<Ast.TypeParamBound>) => new Ast.TypeImplTrait({ bounds })
const tuple = (...elems: ReadonlyArray<Ast.Type>) => new Ast.TypeTuple({ elems })
const fnArgs = (inputs: ReadonlyArray<Ast.Type>) => Array.map(inputs, (input) => new Ast.BareFnArg({ ty: input }))
const fnPtr = (inputs: ReadonlyArray<Ast.Type>) => new Ast.TypeBareFn({ inputs: fnArgs(inputs) })
const fnPtrTo = (inputs: ReadonlyArray<Ast.Type>, output: Ast.Type) =>
  new Ast.TypeBareFn({ inputs: fnArgs(inputs), output })
const fnTrait = (name: string, inputs: ReadonlyArray<Ast.Type>, output: Ast.Type) =>
  bound(seg(name, new Ast.ParenthesizedGenericArguments({ inputs, output })))

// Every type node, including the shapes whose parentheses the grammar decides.
const examples: ReadonlyArray<readonly [Ast.Type, string]> = [
  [u8, "u8"],
  [
    ty("std", "collections", generic("HashMap", ty("String"), ty(generic("Vec", u8)))),
    "std::collections::HashMap<String, Vec<u8>>"
  ],
  [ty(generic("Iterator", new Ast.AssocType({ ident: id("Item"), ty: u8 }))), "Iterator<Item = u8>"],
  [
    ty(generic("Iterator", new Ast.Constraint({ ident: id("Item"), bounds: [bound("Clone")] }))),
    "Iterator<Item: Clone>"
  ],
  [ty(generic("Cow", lt("a"), ty("str"))), "Cow<'a, str>"],
  [ty(generic("Buf", new Ast.GenericConst({ expr: int(4n) }))), "Buf<4>"],
  [ty(generic("Buf", new Ast.GenericConst({ expr: variable("N") }))), "Buf<N>"],
  [ty(generic("Buf", new Ast.GenericConst({ expr: variable("consts", "N") }))), "Buf<{ consts::N }>"],
  [
    new Ast.TypePath({ qself: new Ast.QSelf({ ty: typePath, trait: path("Iterator") }), path: path("Item") }),
    "<T as Iterator>::Item"
  ],
  [
    new Ast.TypePath({ qself: new Ast.QSelf({ ty: new Ast.TypeSlice({ elem: u8 }) }), path: path("Output") }),
    "<[u8]>::Output"
  ],
  [ref(u8), "&u8"],
  [ref(u8, { mutable: true, lifetime: lt("a") }), "&'a mut u8"],
  [ref(ref(u8)), "&&u8"],
  [new Ast.TypePtr({ mutable: false, elem: u8 }), "*const u8"],
  [new Ast.TypePtr({ mutable: true, elem: dyn(bound("Any"), bound("Send")) }), "*mut (dyn Any + Send)"],
  [ref(dyn(bound("Read"))), "&dyn Read"],
  [ref(dyn(bound("Read"), bound("Send"), lt("a"))), "&(dyn Read + Send + 'a)"],
  [ref(impl(bound("Read"), bound("Send"))), "&(impl Read + Send)"],
  [ty(generic("Box", dyn(bound("Error"), bound("Send"), bound("Sync")))), "Box<dyn Error + Send + Sync>"],
  [impl(fnTrait("Fn", [u8], dyn(bound("A"), bound("B"))), bound("Send")), "impl Fn(u8) -> (dyn A + B) + Send"],
  [impl(bound("Iterator"), new Ast.PreciseCapture({ params: [lt("a"), id("T")] })), "impl Iterator + use<'a, T>"],
  [
    dyn(
      new Ast.TraitBound({
        lifetimes: new Ast.BoundLifetimes({ lifetimes: [new Ast.LifetimeParam({ lifetime: lt("a"), bounds: [] })] }),
        path: path(seg("Fn", new Ast.ParenthesizedGenericArguments({ inputs: [ref(u8, { lifetime: lt("a") })] })))
      })
    ),
    "dyn for<'a> Fn(&'a u8)"
  ],
  [new Ast.TypeArray({ elem: u8, len: int(4n) }), "[u8; 4]"],
  [new Ast.TypeSlice({ elem: tuple(u8, typePath) }), "[(u8, T)]"],
  [tuple(), "()"],
  [tuple(u8), "(u8,)"],
  [new Ast.TypeNever(), "!"],
  [new Ast.TypeInfer(), "_"],
  [fnPtr([]), "fn()"],
  [fnPtrTo([u8, ref(ty("str"))], ty("bool")), "fn(u8, &str) -> bool"],
  [fnPtrTo([], dyn(bound("A"), bound("B"))), "fn() -> (dyn A + B)"],
  [
    new Ast.TypeBareFn({
      unsafety: true,
      abi: new Ast.LitStr({ value: new Literal.StringLiteral({ value: "C" }) }),
      inputs: [new Ast.BareFnArg({ name: id("format"), ty: new Ast.TypePtr({ mutable: false, elem: u8 }) })],
      variadic: true
    }),
    'unsafe extern "C" fn(format: *const u8, ...)'
  ],
  [new Ast.TypeBareFn({ inputs: [new Ast.BareFnArg({ name: "_", ty: u8 })] }), "fn(_: u8)"]
]

const typeParam = (name: string, bounds: ReadonlyArray<Ast.TypeParamBound> = []) =>
  new Ast.TypeParam({ ident: id(name), bounds })

const generics = new Ast.Generics({
  params: [
    new Ast.LifetimeParam({ lifetime: lt("a"), bounds: [] }),
    new Ast.LifetimeParam({ lifetime: lt("b"), bounds: [lt("a")] }),
    typeParam("T", [bound("Clone"), lt("a")]),
    typeParam("U", [new Ast.TraitBound({ maybe: true, path: path("Sized") })]),
    new Ast.TypeParam({ ident: id("E"), bounds: [], default: ty("String") }),
    new Ast.ConstParam({ ident: id("N"), ty: ty("usize"), default: int(3n) })
  ],
  whereClause: [
    new Ast.PredicateLifetime({ lifetime: lt("a"), bounds: [lt("static")] }),
    new Ast.PredicateType({ boundedTy: ty(generic("Vec", typePath)), bounds: [bound("Debug")] }),
    new Ast.PredicateType({
      lifetimes: new Ast.BoundLifetimes({ lifetimes: [new Ast.LifetimeParam({ lifetime: lt("c"), bounds: [] })] }),
      boundedTy: ref(typePath, { lifetime: lt("c") }),
      bounds: [
        bound(
          generic("IntoIterator", new Ast.AssocType({ ident: id("Item"), ty: ref(typePath, { lifetime: lt("c") }) }))
        )
      ]
    })
  ]
})

const signature = (node: Ast.Generics, width?: number) =>
  Printer.print(
    Doc.concat(
      Doc.text("fn f"),
      RustPrinter.genericParams(node),
      Doc.text("()"),
      RustPrinter.whereClause(node),
      Doc.text(" {}")
    ),
    { width: width ?? 80 }
  )

describe("Printer.type", () => {
  it.each(examples)("prints %s", (node, expected) => {
    expect(print(node)).toBe(expected)
  })

  it("breaks long argument lists one per line", (ctx) => {
    const long = ty(
      generic("HashMap", ty("std", "string", "String"), ty(generic("Vec", ty(generic("Option", ty("Box", "Thing"))))))
    )
    ctx.expect(print(long, 40)).toMatchInlineSnapshot(`
      "HashMap<
        std::string::String,
        Vec<Option<Box::Thing>>,
      >"
    `)
  })
})

describe("Printer generics", () => {
  it("prints parameters and a where clause", (ctx) => {
    ctx
      .expect(signature(generics, 200))
      .toMatchInlineSnapshot(
        `"fn f<'a, 'b: 'a, T: Clone + 'a, U: ?Sized, E = String, const N: usize = 3>() where 'a: 'static, Vec<T>: Debug, for<'c> &'c T: IntoIterator<Item = &'c T> {}"`
      )
    ctx.expect(signature(generics)).toMatchInlineSnapshot(`
      "fn f<'a, 'b: 'a, T: Clone + 'a, U: ?Sized, E = String, const N: usize = 3>()
      where
        'a: 'static,
        Vec<T>: Debug,
        for<'c> &'c T: IntoIterator<Item = &'c T>, {}"
    `)
  })

  it("prints nothing for empty generics", () => {
    expect(signature(new Ast.Generics({ params: [], whereClause: [] }))).toBe("fn f() {}")
  })
})

describeRust("type syntax", () => {
  it("prints types rustc parses", async () => {
    const source = Array.map(examples, ([node], index) => `type T${index}<'a, T> = ${print(node)};`).join("\n")
    expect(await parseErrors(source)).toEqual(Option.none())
  })

  it("prints generics rustc parses", async () => {
    expect(await parseErrors(`${signature(generics)}\n${signature(generics, 200)}`)).toEqual(Option.none())
  })
})
