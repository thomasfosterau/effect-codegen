import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Printer from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Array from "effect/Array"
import { annotated, annotation, fn, id, nullable, projection, star, type } from "./utils/Build.ts"
import * as KotlinSyntax from "./utils/KotlinSyntax.ts"

const print = (node: Ast.Type, width?: number): string =>
  CorePrinter.print(Printer.type(node), width === undefined ? {} : { width })

const string = type("String")
const int = type("Int")
const unit = type("Unit")
const userType = type("T")

// Every type shape, including each case where the grammar needs parentheses.
const types: ReadonlyArray<readonly [Ast.Type, string]> = [
  [string, "String"],
  [type("kotlin.collections.List", int), "kotlin.collections.List<Int>"],
  [type("Map.Entry", string, nullable(int)), "Map.Entry<String, Int?>"],
  [type("Array", projection("out", type("Number"))), "Array<out Number>"],
  [type("Comparator", projection("in", string)), "Comparator<in String>"],
  [type("List", star), "List<*>"],
  [type("List", type("List", type("List", int))), "List<List<List<Int>>>"],
  [type("object"), "`object`"],
  [nullable(string), "String?"],
  [nullable(nullable(string)), "String??"],
  [fn([], unit), "() -> Unit"],
  [fn([int, ["name", string]], nullable(int)), "(Int, name: String) -> Int?"],
  [fn([], fn([int], unit)), "() -> (Int) -> Unit"],
  [fn([fn([int], unit)], unit), "((Int) -> Unit) -> Unit"],
  [fn([], unit, { receiver: string }), "String.() -> Unit"],
  [fn([], unit, { receiver: nullable(string) }), "String?.() -> Unit"],
  [fn([], unit, { receiver: type("List", userType) }), "List<T>.() -> Unit"],
  [fn([], unit, { receiver: fn([], unit) }), "(() -> Unit).() -> Unit"],
  [fn([], unit, { receiver: annotated(["A"], string) }), "(@A String).() -> Unit"],
  [fn([], unit, { isSuspend: true }), "suspend () -> Unit"],
  [fn([int], unit, { isSuspend: true, receiver: type("CoroutineScope") }), "suspend CoroutineScope.(Int) -> Unit"],
  [nullable(fn([], unit)), "(() -> Unit)?"],
  [nullable(fn([], unit, { isSuspend: true })), "(suspend () -> Unit)?"],
  [nullable(annotated(["A"], string)), "(@A String)?"],
  [annotated(["A"], nullable(string)), "@A String?"],
  [annotated(["Composable"], fn([], unit)), "@Composable () -> Unit"],
  [annotated(["A", "kotlin.B"], fn([], unit, { isSuspend: true })), "@A @kotlin.B suspend () -> Unit"],
  [type("List", annotated(["Composable"], fn([], unit))), "List<@Composable () -> Unit>"],
  [type("Map", projection("out", fn([], unit)), star), "Map<out () -> Unit, *>"],
  [new Ast.DefinitelyNonNullableType({ type: userType }), "T & Any"],
  [nullable(new Ast.DefinitelyNonNullableType({ type: userType })), "(T & Any)?"],
  [type("List", new Ast.DefinitelyNonNullableType({ type: userType })), "List<T & Any>"]
]

describe("Printer.type", () => {
  it("prints each type, parenthesising where the grammar needs it", ({ expect }) => {
    expect(Array.map(types, ([node]) => print(node))).toEqual(Array.map(types, ([, text]) => text))
  })

  it("breaks long argument lists one per line with a trailing comma", ({ expect }) => {
    const long = type(
      "Map",
      type("VeryLongKeyTypeName"),
      fn(
        [
          ["first", type("FirstArgument")],
          ["second", type("SecondArgument")]
        ],
        nullable(type("ResultType"))
      )
    )
    expect(print(long, 40)).toMatchSnapshot()
  })
})

const typeParameters = [
  new Ast.TypeParameter({ annotations: [], isReified: false, variance: "invariant", name: id("T") }),
  new Ast.TypeParameter({ annotations: [], isReified: false, variance: "out", name: id("R"), bound: type("Any") }),
  new Ast.TypeParameter({ annotations: [], isReified: true, variance: "in", name: id("E") }),
  new Ast.TypeParameter({
    annotations: [annotation("A")],
    isReified: false,
    variance: "invariant",
    name: id("K"),
    bound: nullable(type("Comparable", type("K")))
  })
]

const constraints = [
  new Ast.TypeConstraint({ annotations: [], name: id("T"), bound: type("CharSequence") }),
  new Ast.TypeConstraint({ annotations: [], name: id("T"), bound: type("Comparable", userType) })
]

describe("type parameters", () => {
  it("prints parameters with variance, reified and bounds", ({ expect }) => {
    expect(CorePrinter.print(Printer.typeParameters(typeParameters))).toBe(
      "<T, out R : Any, reified in E, @A K : Comparable<K>?>"
    )
    expect(CorePrinter.print(Printer.typeParameters([]))).toBe("")
  })

  it("prints a where clause, breaking it one constraint per line", ({ expect }) => {
    expect(CorePrinter.print(Printer.typeConstraints(constraints))).toBe(" where T : CharSequence, T : Comparable<T>")
    expect(CorePrinter.print(Printer.typeConstraints(constraints), { width: 30 })).toBe(
      " where\n  T : CharSequence,\n  T : Comparable<T>"
    )
    expect(CorePrinter.print(Printer.typeConstraints([]))).toBe("")
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "parses every type and type parameter list",
    (ctx) => {
      const declarations = Array.map(types, ([node], index) => `val v${index}: ${print(node)} = TODO()`)
      const generic = `fun ${CorePrinter.print(Printer.typeParameters(typeParameters))} f()${CorePrinter.print(Printer.typeConstraints(constraints))} {}`
      const broken = `val long: ${print(type("Map", type("VeryLongKeyTypeName"), fn([["first", type("FirstArgument")]], unit)), 20)} = TODO()`
      return KotlinSyntax.check(ctx, { "types.kt": [...declarations, generic, broken, ""].join("\n") })
    },
    KotlinSyntax.timeout
  )
})
