import { describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-typescript/Literal"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Array from "effect/Array"
import * as Record from "effect/Record"
import {
  array,
  boolean,
  conditional,
  fn,
  id,
  infer,
  keyword,
  intersection,
  keyof,
  literal,
  name,
  never,
  number,
  typeLiteral,
  param,
  prop,
  ref,
  string,
  typeParam,
  union,
  unknown
} from "./utils/Build.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (node: Ast.Type, width = 80): string => Printer.print(TypeScriptPrinter.type(node), { width })

// Prints each type as an alias in one file and checks it parses.
const parses = (types: Record.ReadonlyRecord<string, Ast.Type>): ReadonlyArray<string> =>
  TypeScriptSyntax.errors({
    "types.ts": Record.collect(types, (key, node) => `type X${key} = ${print(node)}`).join("\n")
  })

const firstTypeReference = ref("T")
const secondTypeReference = ref("U")

// One of every type node, each with its options.
const everyType: Record.ReadonlyRecord<string, Ast.Type> = {
  Keywords: union(
    ...Array.map(
      [
        "any",
        "unknown",
        "never",
        "void",
        "undefined",
        "null",
        "boolean",
        "number",
        "bigint",
        "string",
        "symbol",
        "object"
      ] as const,
      (word) => keyword(word)
    )
  ),
  This: new Ast.ThisType({}),
  Reference: ref("Map", string, ref("Array", number)),
  Qualified: ref("React.FC", ref("Props")),
  QualifiedReserved: ref("ns.default.class"),
  Literals: union(
    literal("a"),
    literal(1),
    literal(-1),
    literal(true),
    new Ast.LiteralType({ literal: Literal.bigint(10n) }),
    new Ast.LiteralType({ literal: Literal.nullLiteral })
  ),
  Template: new Ast.TemplateLiteralType({
    head: "on-`${x}`-",
    spans: [
      new Ast.TemplateLiteralTypeSpan({ type: string, text: "-" }),
      new Ast.TemplateLiteralTypeSpan({ type: union(literal("a"), literal("b")), text: "" })
    ]
  }),
  Array: array(string),
  Tuple: new Ast.TupleType({
    elements: [string, new Ast.OptionalType({ type: number }), new Ast.RestType({ type: array(boolean) })]
  }),
  EmptyTuple: new Ast.TupleType({}),
  NamedTuple: new Ast.TupleType({
    elements: [
      new Ast.NamedTupleMember({ name: name("first"), type: string }),
      new Ast.NamedTupleMember({ name: name("second"), isOptional: true, type: number }),
      new Ast.NamedTupleMember({ name: name("rest"), isRest: true, type: array(boolean) })
    ]
  }),
  Intersection: intersection(ref("A"), ref("B")),
  Function: fn([param("a", string), param("b?", number), param("...rest", array(boolean))], ref("Promise", unknown), [
    new Ast.TypeParameter({ name: id("T"), default: unknown })
  ]),
  ThisParameter: fn([param("this", ref("Window"))], keyword("void")),
  Guard: fn([param("value", unknown)], new Ast.TypePredicate({ parameterName: id("value"), type: string })),
  Assertion: fn([param("value", unknown)], new Ast.TypePredicate({ asserts: true, parameterName: id("value") })),
  AssertsIs: fn(
    [param("value", unknown)],
    new Ast.TypePredicate({ asserts: true, parameterName: id("value"), type: string })
  ),
  Constructor: new Ast.ConstructorType({ parameters: [param("x", number)], type: ref("Date") }),
  AbstractConstructor: new Ast.ConstructorType({ isAbstract: true, type: ref("Base") }),
  Object: new Ast.TypeLiteral({
    members: [
      prop("a", string),
      prop("b", number, { optional: true, readonly: true }),
      prop("class", boolean),
      new Ast.PropertySignature({ name: Literal.string("quoted-key"), type: string }),
      new Ast.PropertySignature({ name: Literal.number(0), type: string }),
      new Ast.MethodSignature({
        name: name("method"),
        isOptional: true,
        typeParameters: [typeParam("T")],
        parameters: [param("x", firstTypeReference)],
        type: firstTypeReference
      }),
      new Ast.CallSignature({ parameters: [param("x", number)], type: string }),
      new Ast.ConstructSignature({ type: ref("Self") }),
      new Ast.IndexSignature({ isReadonly: true, name: id("key"), keyType: string, type: unknown }),
      new Ast.GetAccessorSignature({ name: name("size"), type: number }),
      new Ast.SetAccessorSignature({ name: name("size"), parameter: param("value", number) })
    ]
  }),
  EmptyObject: typeLiteral(),
  Query: new Ast.TypeQuery({ exprName: [id("console"), name("log")] }),
  QueryArguments: new Ast.TypeQuery({ exprName: [id("make")], typeArguments: [string] }),
  Operators: union(keyof(firstTypeReference), new Ast.TypeOperator({ operator: "readonly", type: array(string) })),
  Indexed: new Ast.IndexedAccessType({ objectType: firstTypeReference, indexType: literal("key") }),
  Conditional: conditional(firstTypeReference, ref("Array", infer("E")), ref("E"), never),
  InferConstraint: conditional(
    firstTypeReference,
    new Ast.TupleType({ elements: [infer("H", string)] }),
    ref("H"),
    never
  ),
  Mapped: new Ast.MappedType({
    name: id("K"),
    constraint: keyof(firstTypeReference),
    type: new Ast.IndexedAccessType({ objectType: firstTypeReference, indexType: ref("K") })
  }),
  MappedModifiers: new Ast.MappedType({
    readonly: "minus",
    name: id("K"),
    constraint: keyof(firstTypeReference),
    nameType: new Ast.TemplateLiteralType({
      head: "get",
      spans: [new Ast.TemplateLiteralTypeSpan({ type: ref("K"), text: "" })]
    }),
    optional: "plus",
    type: string
  }),
  MappedAdd: new Ast.MappedType({ readonly: "add", name: id("K"), constraint: string, optional: "add" }),
  Import: new Ast.ImportType({
    argument: "./module.js",
    qualifier: [name("Foo"), name("Bar")],
    typeArguments: [string]
  }),
  ImportTypeOf: new Ast.ImportType({ isTypeOf: true, argument: "node:fs" })
}

// Tests run concurrently, so each asserts through its own `expect`.
describe("types", () => {
  it("prints every type node", ({ expect }) => {
    expect(Record.map(everyType, (node) => print(node))).toMatchSnapshot()
  })

  it("parses every type node", ({ expect }) => {
    expect(parses({ ...everyType, Generic: ref("Generic", firstTypeReference, secondTypeReference) })).toEqual([])
  })

  it("prints unique symbol where TypeScript allows it", ({ expect }) => {
    const unique = print(new Ast.TypeOperator({ operator: "unique", type: keyword("symbol") }))
    expect(unique).toBe("unique symbol")
    expect(TypeScriptSyntax.errors({ "unique.ts": `declare const sym: ${unique}` })).toEqual([])
  })

  it("refuses mixing labelled and unlabelled tuple elements", ({ expect }) => {
    expect(
      () => new Ast.TupleType({ elements: [string, new Ast.NamedTupleMember({ name: name("a"), type: string })] })
    ).toThrow()
  })

  it("refuses a type guard without a type, and a reserved word as a type parameter", ({ expect }) => {
    expect(() => new Ast.TypePredicate({ parameterName: id("x") })).toThrow()
    expect(() => new Ast.TypeParameter({ name: name("class") })).toThrow()
    expect(() => ref("class")).toThrow()
  })

  it("orders type parameter modifiers as TypeScript requires", ({ expect }) => {
    const node = new Ast.TypeParameter({ modifiers: ["out", "in", "const"], name: id("T") })
    expect(Printer.print(TypeScriptPrinter.typeParameter(node))).toBe("const in out T")
  })
})

describe("parentheses", () => {
  const functionType = fn([], string)
  const cases: ReadonlyArray<readonly [string, Ast.Type, string]> = [
    ["a function in a union", union(functionType, number), "(() => string) | number"],
    ["a union in a function's return", fn([], union(string, number)), "() => string | number"],
    ["a union in an intersection", intersection(union(ref("A"), ref("B")), ref("C")), "(A | B) & C"],
    ["an intersection in a union", union(intersection(ref("A"), ref("B")), ref("C")), "(A & B) | C"],
    ["keyof in a union", union(keyof(firstTypeReference), secondTypeReference), "keyof T | U"],
    ["a union in an array", array(union(string, number)), "(string | number)[]"],
    ["a function in an array", array(functionType), "(() => string)[]"],
    ["keyof in an array", array(keyof(firstTypeReference)), "(keyof T)[]"],
    ["an array in keyof", keyof(array(firstTypeReference)), "keyof T[]"],
    ["a union in keyof", keyof(union(firstTypeReference, secondTypeReference)), "keyof (T | U)"],
    ["nested arrays", array(array(firstTypeReference)), "T[][]"],
    ["nested unions", union(union(ref("A"), ref("B")), ref("C")), "A | B | C"],
    [
      "a union in an indexed access object",
      new Ast.IndexedAccessType({
        objectType: union(firstTypeReference, secondTypeReference),
        indexType: union(literal("a"), literal("b"))
      }),
      `(T | U)["a" | "b"]`
    ],
    [
      "a conditional in a conditional's check, but not its branches",
      conditional(
        conditional(firstTypeReference, secondTypeReference, firstTypeReference, secondTypeReference),
        secondTypeReference,
        conditional(firstTypeReference, secondTypeReference, firstTypeReference, secondTypeReference),
        never
      ),
      "(T extends U ? T : U) extends U ? T extends U ? T : U : never"
    ],
    [
      "a conditional in a conditional's extends",
      conditional(
        firstTypeReference,
        conditional(firstTypeReference, secondTypeReference, firstTypeReference, secondTypeReference),
        firstTypeReference,
        secondTypeReference
      ),
      "T extends (T extends U ? T : U) ? T : U"
    ],
    [
      "a function returning a conditional in a conditional's extends",
      conditional(
        firstTypeReference,
        fn([], conditional(firstTypeReference, secondTypeReference, firstTypeReference, secondTypeReference)),
        firstTypeReference,
        secondTypeReference
      ),
      "T extends (() => T extends U ? T : U) ? T : U"
    ],
    [
      "a function in a conditional's check",
      conditional(functionType, secondTypeReference, firstTypeReference, secondTypeReference),
      "(() => string) extends U ? T : U"
    ],
    [
      "a function in a conditional's extends",
      conditional(firstTypeReference, fn([param("...args", array(unknown))], infer("R")), ref("R"), never),
      "T extends (...args: unknown[]) => infer R ? R : never"
    ],
    [
      "a constrained infer as a conditional's extends",
      conditional(firstTypeReference, infer("U", string), secondTypeReference, never),
      "T extends (infer U extends string) ? U : never"
    ],
    [
      "infer in an array",
      conditional(firstTypeReference, array(infer("U")), secondTypeReference, never),
      "T extends (infer U)[] ? U : never"
    ],
    [
      "an optional union in a tuple",
      new Ast.TupleType({ elements: [new Ast.OptionalType({ type: union(firstTypeReference, secondTypeReference) })] }),
      "[(T | U)?]"
    ],
    [
      "a constructor in an intersection",
      intersection(new Ast.ConstructorType({ type: firstTypeReference }), secondTypeReference),
      "(new () => T) & U"
    ]
  ]

  it("parenthesises exactly where the grammar needs it", ({ expect }) => {
    expect(Array.map(cases, ([, node]) => print(node))).toEqual(Array.map(cases, ([, , expected]) => expected))
  })

  it("parses every case", ({ expect }) => {
    expect(
      parses(Record.fromEntries(Array.map(cases, ([, node], index) => [`P${index}<T, U>`, node] as const)))
    ).toEqual([])
  })
})

const long = (prefix: string) => Array.map(Array.range(1, 6), (index) => ref(`${prefix}LongTypeName${index}`))
const wide = (node: Ast.Type) => print(node, 30)

describe("layout", () => {
  it("breaks long unions before each bar", ({ expect }) => {
    expect(print(union(...long("Union")))).toMatchSnapshot()
  })

  it("breaks long object types one member per line", ({ expect }) => {
    const members = Array.map(Array.range(1, 5), (index) => prop(`someLongPropertyName${index}`, union(string, number)))
    expect(print(typeLiteral(...members))).toMatchSnapshot()
  })

  it("breaks long parameter lists without a comma after a rest parameter", ({ expect }) => {
    const parameters = [
      param("firstParameter", string),
      param("secondParameter", number),
      param("...rest", array(unknown))
    ]
    expect(print(fn(parameters, ref("Promise", ref("ReadonlyArray", string))), 60)).toMatchSnapshot()
  })

  it("breaks long conditional types before ? and :", ({ expect }) => {
    expect(
      print(
        conditional(ref("SomeLongTypeName"), ref("AnotherLongTypeName", infer("Element")), ref("Element"), never),
        60
      )
    ).toMatchSnapshot()
  })

  it("parses broken layouts", ({ expect }) => {
    const source = [
      `type A = ${wide(union(...long("Union")))}`,
      `type B = ${wide(typeLiteral(prop("a", string), prop("b", union(...long("Inner")))))}`,
      `type C = ${wide(fn([param("firstParameter", string), param("...rest", array(unknown))], string))}`
    ].join("\n")
    expect(TypeScriptSyntax.errors({ "layout.ts": source })).toEqual([])
  })
})
