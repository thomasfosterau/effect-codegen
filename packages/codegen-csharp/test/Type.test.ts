import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as CSharpPrinter from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Arr from "effect/Array"
import * as Schema from "effect/Schema"
import { array, id, int, named, nullable, pointer, predefined, string } from "./utils/Build.ts"
import * as Roslyn from "./utils/Roslyn.ts"

const print = (type: Ast.Type): string => Printer.print(CSharpPrinter.type(type))

const tuple = (...elements: ReadonlyArray<Ast.Type | readonly [Ast.Type, string]>): Ast.TupleType =>
  new Ast.TupleType({
    elements: Arr.map(elements, (element) =>
      Schema.is(Ast.Type)(element)
        ? new Ast.TupleElement({ type: element })
        : new Ast.TupleElement({ type: element[0], identifier: id(element[1]) })
    )
  })

const fnPointer = (
  callingConvention: Ast.FunctionPointerType["callingConvention"],
  parameters: Arr.NonEmptyReadonlyArray<readonly [Ast.FunctionPointerRefKind, Ast.Type]>,
  unmanagedConventions: ReadonlyArray<string> = []
): Ast.FunctionPointerType =>
  new Ast.FunctionPointerType({
    callingConvention,
    unmanagedConventions: Arr.map(unmanagedConventions, id),
    parameters: Arr.map(parameters, ([refKind, type]) => new Ast.FunctionPointerParameter({ refKind, type }))
  })

const omitted = new Ast.OmittedTypeArgument({})

// Field types that compile in an unsafe class with `System.Collections.Generic` in scope.
const fieldTypes: ReadonlyArray<Ast.Type> = [
  ...Arr.map(Ast.PredefinedKeyword.literals, (keyword) =>
    keyword === "void" ? pointer(predefined(keyword)) : predefined(keyword)
  ),
  named("List", int),
  named("Dictionary", string, named("List", nullable(string))),
  named("System.Collections.Generic.KeyValuePair", string, int),
  new Ast.QualifiedName({
    left: new Ast.AliasQualifiedName({ alias: "global", name: new Ast.IdentifierName({ identifier: id("System") }) }),
    right: new Ast.IdentifierName({ identifier: id("Guid") })
  }),
  array(int, 1),
  array(int, 2),
  array(int, 1, 2, 3),
  array(array(int, 2), 1),
  nullable(array(int, 1)),
  array(nullable(int), 1),
  array(nullable(array(string, 1)), 1),
  nullable(int),
  nullable(named("List", nullable(string))),
  pointer(int),
  pointer(pointer(predefined("byte"))),
  pointer(nullable(int)),
  array(pointer(int), 1),
  tuple(int, string),
  tuple([int, "Count"], [string, "Name"], nullable(tuple(int, int))),
  array(tuple(int, int), 1),
  fnPointer("default", [["none", predefined("void")]]),
  fnPointer("managed", [
    ["ref", int],
    ["in", string],
    ["out", int],
    ["ref readonly", int]
  ]),
  fnPointer("unmanaged", [
    ["none", int],
    ["none", int]
  ]),
  fnPointer("unmanaged", [["ref readonly", int]], ["Cdecl", "SuppressGCTransition"]),
  array(fnPointer("default", [["none", int]]), 1)
]

describe("Printer.type", () => {
  it("prints every kind of type", ({ expect }) => {
    expect(Arr.map(fieldTypes, print)).toMatchSnapshot()
  })

  it("prints ref and scoped types", ({ expect }) => {
    expect(
      Arr.map(
        [
          new Ast.RefType({ isReadOnly: false, type: int }),
          new Ast.RefType({ isReadOnly: true, type: named("List", int) }),
          new Ast.ScopedType({ type: new Ast.RefType({ isReadOnly: false, type: named("Span", int) }) })
        ],
        print
      )
    ).toEqual(["ref int", "ref readonly List<int>", "scoped ref Span<int>"])
  })

  it("prints unbound generic names", ({ expect }) => {
    expect(
      Arr.map(
        [
          named("List", omitted),
          named("Dictionary", omitted, omitted),
          named("System.Func", omitted, omitted, omitted)
        ],
        print
      )
    ).toEqual(["List<>", "Dictionary<,>", "System.Func<,,>"])
  })

  it("breaks long type argument lists", ({ expect }) => {
    const long = named(
      "Dictionary",
      named("SomeVeryLongTypeName", string, int),
      named("AnotherVeryLongTypeName", named("List", string))
    )
    expect(Printer.print(CSharpPrinter.type(long), { width: 40 })).toBe(
      ["Dictionary<", "  SomeVeryLongTypeName<string, int>,", "  AnotherVeryLongTypeName<List<string>>", ">"].join("\n")
    )
  })

  it("refuses types C# can't write", ({ expect }) => {
    const refused = [
      () => new Ast.NullableType({ elementType: nullable(int) }),
      () => new Ast.NullableType({ elementType: pointer(int) }),
      () => new Ast.TupleType({ elements: [new Ast.TupleElement({ type: int })] }),
      () => new Ast.GenericName({ identifier: id("Dictionary"), typeArguments: [int, omitted] }),
      () => fnPointer("default", [["out", int]]),
      () => fnPointer("managed", [["none", int]], ["Cdecl"]),
      () => new Ast.ClassOrStructConstraint({ kind: "struct", isNullable: true })
    ]
    Arr.forEach(refused, (make) => expect(make).toThrow("Schema validation failed"))
  })
})

const T = id("T")
const U = id("U")

const clause = (name: typeof T, ...constraints: Arr.NonEmptyReadonlyArray<Ast.TypeParameterConstraint>) =>
  new Ast.TypeParameterConstraintClause({ name, constraints })

const genericMethods = [
  // Constraints are given out of order: the printer sorts them.
  [
    [new Ast.TypeParameter({ variance: "none", identifier: T })],
    [
      clause(
        T,
        new Ast.ConstructorConstraint({}),
        new Ast.TypeConstraint({ type: named("IComparable", new Ast.IdentifierName({ identifier: T })) }),
        new Ast.ClassOrStructConstraint({ kind: "class", isNullable: true })
      )
    ]
  ],
  [
    [
      new Ast.TypeParameter({ variance: "none", identifier: T }),
      new Ast.TypeParameter({ variance: "none", identifier: U })
    ],
    [
      clause(T, new Ast.ClassOrStructConstraint({ kind: "struct", isNullable: false })),
      clause(U, new Ast.KeywordConstraint({ keyword: "notnull" }))
    ]
  ],
  [
    [new Ast.TypeParameter({ variance: "none", identifier: T })],
    [clause(T, new Ast.AllowsRefStructConstraint({}), new Ast.KeywordConstraint({ keyword: "unmanaged" }))]
  ]
] as const

const method = ([parameters, clauses]: (typeof genericMethods)[number], i: number): string =>
  Printer.print(
    Doc.concat(
      Doc.group(
        Doc.concat(
          Doc.text(`void M${i}`),
          CSharpPrinter.typeParameterList(parameters),
          Doc.text("()"),
          CSharpPrinter.constraintClauses(clauses)
        )
      ),
      Doc.text(" { }")
    )
  )

describe("type parameters", () => {
  it("prints variance and sorted constraint clauses", ({ expect }) => {
    expect(Arr.map(genericMethods, method)).toMatchSnapshot()
  })
})

layer(NodeServices.layer)("types under Roslyn", (roslyn) => {
  roslyn.effect("compiles every type as a field, and ref and scoped types where they go", (ctx) => {
    const fields = Arr.map(fieldTypes, (type, i) => `    ${print(type)} f${i};`)
    return Roslyn.expectCompiles(
      ctx,
      [
        "#nullable enable",
        "using System;",
        "using System.Collections.Generic;",
        "unsafe class C",
        "{",
        ...fields,
        "    int value;",
        `    ${print(new Ast.RefType({ isReadOnly: false, type: int }))} Get() => ref value;`,
        `    ${print(new Ast.RefType({ isReadOnly: true, type: int }))} Read() => ref value;`,
        `    static void Use(${print(new Ast.ScopedType({ type: new Ast.RefType({ isReadOnly: false, type: named("Span", int) }) }))} span) { }`,
        `    static Type Unbound() => typeof(${print(named("Dictionary", omitted, omitted))});`,
        ...Arr.map(genericMethods, method),
        "}",
        `interface IVariant${Printer.print(CSharpPrinter.typeParameterList([new Ast.TypeParameter({ variance: "in", identifier: T }), new Ast.TypeParameter({ variance: "out", identifier: U })]))} { U Map(T value); }`
      ].join("\n")
    )
  })
})
