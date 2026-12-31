import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, expect, it, layer } from "@effect/vitest"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-swift/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-swift/Printer"
import * as Array from "effect/Array"
import * as Result from "effect/Result"
import { expectParses } from "./utils/swiftc.ts"

const id = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (made) => made, onFailure: (error) => assert.fail(error.message) })
const named = (name: string, ...args: ReadonlyArray<Ast.Type>) =>
  Array.isReadonlyArrayNonEmpty(args) ? Ast.typeNamed(id(name), args) : Ast.typeNamed(id(name))
const print = (node: Ast.Type, width?: number) =>
  CorePrinter.print(Printer.type(node), width === undefined ? {} : { width })

const Int = named("Int")
const String = named("String")
const Bool = named("Bool")
const Void = named("Void")
const firstIdentifierType = named("P")
const secondIdentifierType = named("Q")

const element = (type: Ast.Type, options?: Omit<ConstructorParameters<typeof Ast.TupleTypeElement>[0], "type">) =>
  new Ast.TupleTypeElement({ ...options, type })
const fn = (
  parameters: ReadonlyArray<Ast.Type | Ast.TupleTypeElement>,
  returnType: Ast.Type,
  effectSpecifiers = new Ast.EffectSpecifiers({})
) =>
  new Ast.FunctionType({
    parameters: Array.map(parameters, (parameter) =>
      parameter instanceof Ast.TupleTypeElement ? parameter : element(parameter)
    ),
    returnType,
    effectSpecifiers
  })
const optional = (wrappedType: Ast.Type) => new Ast.OptionalType({ wrappedType })
const some = (constraint: Ast.IdentifierType | Ast.MemberType | Ast.CompositionType | Ast.MetatypeType) =>
  new Ast.SomeOrAnyType({ specifier: "some", constraint })
const any = (constraint: Ast.IdentifierType | Ast.MemberType | Ast.CompositionType | Ast.MetatypeType) =>
  new Ast.SomeOrAnyType({ specifier: "any", constraint })
const metatype = (baseType: Ast.Type) => new Ast.MetatypeType({ baseType, metatypeSpecifier: "Type" })
const composition = (...elements: ReadonlyArray<Ast.IdentifierType | Ast.MemberType>) =>
  new Ast.CompositionType({ elements })
const attr = (name: string) => new Ast.Attribute({ attributeName: named(name) })

// Every kind of type, and the nestings where the grammar needs parentheses.
const cases: ReadonlyArray<Ast.Type> = [
  Int,
  named("Dictionary", String, named("Array", Int)),
  Ast.typeNamed("Self"),
  Ast.typeNamed("Any"),
  new Ast.MemberType({ baseType: named("Swift"), name: id("Array"), genericArguments: [Int] }),
  new Ast.MemberType({ baseType: Ast.typeNamed("Self"), name: id("Element") }),
  new Ast.MemberType({ baseType: named("Foo"), name: id("Type") }),
  optional(Int),
  optional(optional(Int)),
  new Ast.ImplicitlyUnwrappedOptionalType({ wrappedType: String }),
  new Ast.ArrayType({ element: optional(Int) }),
  optional(new Ast.ArrayType({ element: Int })),
  new Ast.DictionaryType({ key: String, value: new Ast.ArrayType({ element: Int }) }),
  new Ast.TupleType({ elements: [] }),
  new Ast.TupleType({ elements: [element(Int)] }),
  new Ast.TupleType({ elements: [element(Int, { firstName: id("x") }), element(Int, { firstName: id("y") })] }),
  fn([], Void),
  fn([Int, element(String, { firstName: "_", secondName: id("name") })], Bool),
  fn([element(Int, { ellipsis: true })], Void),
  fn([], Int, new Ast.EffectSpecifiers({ async: true, throws: true })),
  fn([], Int, new Ast.EffectSpecifiers({ throws: named("ParseError") })),
  fn([Int], fn([String], Bool)),
  fn([fn([Int], Void)], Void),
  optional(fn([], Void)),
  metatype(fn([], Void)),
  composition(firstIdentifierType, secondIdentifierType),
  optional(composition(firstIdentifierType, secondIdentifierType)),
  fn([], composition(firstIdentifierType, secondIdentifierType)),
  some(named("View")),
  any(named("Error")),
  optional(any(firstIdentifierType)),
  metatype(any(firstIdentifierType)),
  any(metatype(firstIdentifierType)),
  any(composition(firstIdentifierType, secondIdentifierType)),
  metatype(Int),
  new Ast.MetatypeType({ baseType: firstIdentifierType, metatypeSpecifier: "Protocol" }),
  metatype(optional(Int)),
  new Ast.AttributedType({ specifiers: ["inout"], baseType: Int }),
  new Ast.AttributedType({ attributes: [attr("escaping"), attr("Sendable")], baseType: fn([], Void) }),
  optional(new Ast.AttributedType({ attributes: [attr("Sendable")], baseType: fn([], Void) })),
  new Ast.AttributedType({
    attributes: [
      new Ast.Attribute({
        attributeName: named("convention"),
        arguments: [new Ast.LabeledExpr({ expression: Ast.reference(id("c")) })]
      })
    ],
    baseType: fn([Int], Int)
  }),
  new Ast.PackExpansionType({ repetitionPattern: new Ast.PackElementType({ pack: named("T") }) })
]

const generics = new Ast.GenericParameterClause({
  parameters: [
    new Ast.GenericParameter({ name: id("T") }),
    new Ast.GenericParameter({ name: id("U"), inheritedType: named("Hashable") }),
    new Ast.GenericParameter({ each: true, name: id("V") })
  ]
})
const requirements = new Ast.GenericWhereClause({
  requirements: [
    new Ast.ConformanceRequirement({
      leftType: named("T"),
      rightType: composition(firstIdentifierType, secondIdentifierType)
    }),
    new Ast.SameTypeRequirement({
      leftType: new Ast.MemberType({ baseType: named("T"), name: id("Element") }),
      rightType: named("U")
    }),
    new Ast.ConformanceRequirement({ leftType: named("U"), rightType: named("AnyObject") })
  ]
})
const genericFunction = (width?: number) =>
  CorePrinter.print(
    Printer.genericParameterClause(generics).pipe((params) =>
      Doc.concat(Doc.text("func f"), params, Doc.text("()"), Printer.genericWhereClause(requirements), Doc.text(" {}"))
    ),
    width === undefined ? {} : { width }
  )

describe("Swift types", () => {
  it("prints every type, parenthesising where the grammar needs it", () => {
    expect(Array.map(cases, (node) => print(node))).toMatchInlineSnapshot(`
      [
        "Int",
        "Dictionary<String, Array<Int>>",
        "Self",
        "Any",
        "Swift.Array<Int>",
        "Self.Element",
        "Foo.\`Type\`",
        "Int?",
        "Int??",
        "String!",
        "[Int?]",
        "[Int]?",
        "[String: [Int]]",
        "()",
        "(Int)",
        "(x: Int, y: Int)",
        "() -> Void",
        "(Int, _ name: String) -> Bool",
        "(Int...) -> Void",
        "() async throws -> Int",
        "() throws(ParseError) -> Int",
        "(Int) -> (String) -> Bool",
        "((Int) -> Void) -> Void",
        "(() -> Void)?",
        "(() -> Void).Type",
        "P & Q",
        "(P & Q)?",
        "() -> P & Q",
        "some View",
        "any Error",
        "(any P)?",
        "(any P).Type",
        "any P.Type",
        "any P & Q",
        "Int.Type",
        "P.Protocol",
        "Int?.Type",
        "inout Int",
        "@escaping @Sendable () -> Void",
        "(@Sendable () -> Void)?",
        "@convention(c) (Int) -> Int",
        "repeat each T",
      ]
    `)
  })

  it("breaks long generic arguments and parameter lists", () => {
    const long = fn(
      [
        element(named("Dictionary", String, named("Array", Int)), { firstName: "_", secondName: id("values") }),
        element(named("Set", String), { firstName: "_", secondName: id("keys") })
      ],
      named("Result", named("Dictionary", String, Int), named("Error")),
      new Ast.EffectSpecifiers({ async: true, throws: true })
    )
    expect(print(long, 60)).toMatchInlineSnapshot(`
      "(
        _ values: Dictionary<String, Array<Int>>,
        _ keys: Set<String>
      ) async throws -> Result<Dictionary<String, Int>, Error>"
    `)
  })

  it("prints generic parameter and where clauses", () => {
    expect(genericFunction()).toMatchInlineSnapshot(
      `"func f<T, U: Hashable, each V>() where T: P & Q, T.Element == U, U: AnyObject {}"`
    )
    expect(genericFunction(40)).toMatchInlineSnapshot(`
      "func f<T, U: Hashable, each V>()
        where T: P & Q,
              T.Element == U,
              U: AnyObject {}"
    `)
  })
})

layer(NodeServices.layer)("Swift types under swiftc", (swiftc) => {
  swiftc.effect("parses every type as a parameter type", () =>
    expectParses(Array.map(cases, (node, index) => `func f${index}(_ x: ${print(node)}) {}`).join("\n"))
  )

  swiftc.effect("parses generic clauses, broken or not", () =>
    expectParses(`${genericFunction()}\n${genericFunction(40).replace("func f", "func g")}`)
  )
})
