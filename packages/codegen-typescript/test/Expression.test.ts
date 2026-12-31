import { assert, describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen-typescript/Literal"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import {
  array,
  arrow,
  binary,
  block,
  call,
  dot,
  expr,
  id,
  ident,
  name,
  num,
  number,
  objectLiteral,
  param,
  prefix,
  property,
  ref,
  ret,
  str,
  string,
  typeParam
} from "./utils/Build.ts"
import * as Tree from "./utils/Tree.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (node: Ast.Expression, width = 80): string => Printer.print(TypeScriptPrinter.expression(node), { width })

// Prints as a statement, which parenthesises what would start like one.
const printStatement = (node: Ast.Expression, width = 80): string =>
  Printer.print(TypeScriptPrinter.statement(expr(node)), { width })

// Statements go in an async function in a module, where `await` and
// `import.meta` are allowed.
const parses = (sources: ReadonlyArray<string>): ReadonlyArray<string> =>
  TypeScriptSyntax.errors({ "expressions.ts": ["export async function f() {", ...sources, "}"].join("\n") })

const firstIdentifierReference = ident("a")
const secondIdentifierReference = ident("b")
const thirdIdentifierReference = ident("c")

// One of every expression node, each with its options.
const everyExpression: ReadonlyArray<Ast.Expression> = [
  str("text"),
  num(1.5),
  Literal.bigint(10n),
  Literal.boolean(true),
  Literal.nullLiteral,
  Literal.regularExpression("a+", "g"),
  firstIdentifierReference,
  new Ast.ThisExpression({}),
  new Ast.TemplateExpression({ head: "plain" }),
  new Ast.TemplateExpression({
    head: "a `${",
    spans: [
      new Ast.TemplateSpan({
        expression: binary(firstIdentifierReference, "+", secondIdentifierReference),
        text: " and "
      }),
      new Ast.TemplateSpan({ expression: call("f"), text: "" })
    ]
  }),
  new Ast.TaggedTemplateExpression({
    tag: ident("html"),
    typeArguments: [string],
    template: new Ast.TemplateExpression({
      head: "<p>",
      spans: [new Ast.TemplateSpan({ expression: firstIdentifierReference, text: "</p>" })]
    })
  }),
  new Ast.ArrayLiteralExpression({
    elements: [
      firstIdentifierReference,
      new Ast.SpreadElement({ expression: secondIdentifierReference }),
      new Ast.OmittedExpression({}),
      thirdIdentifierReference
    ]
  }),
  new Ast.ArrayLiteralExpression({ elements: [firstIdentifierReference, new Ast.OmittedExpression({})] }),
  new Ast.ArrayLiteralExpression({ elements: [] }),
  objectLiteral(
    property("a", num(1)),
    property("class", num(2)),
    new Ast.PropertyAssignment({ name: str("quoted key"), initializer: num(3) }),
    new Ast.PropertyAssignment({
      name: new Ast.ComputedPropertyName({ expression: dot(ident("Symbol"), "iterator") }),
      initializer: num(4)
    }),
    new Ast.ShorthandPropertyAssignment({ name: id("b") }),
    new Ast.SpreadAssignment({ expression: thirdIdentifierReference }),
    new Ast.MethodDeclaration({
      name: name("method"),
      parameters: [param("x", number)],
      type: number,
      body: block(ret(ident("x")))
    }),
    new Ast.MethodDeclaration({ modifiers: ["async"], isGenerator: true, name: name("stream"), body: block() }),
    new Ast.GetAccessorDeclaration({ name: name("size"), type: number, body: block(ret(num(0))) }),
    new Ast.SetAccessorDeclaration({ name: name("size"), parameter: param("value", number), body: block() })
  ),
  objectLiteral(),
  dot(firstIdentifierReference, "default"),
  dot(firstIdentifierReference, "b", true),
  new Ast.PropertyAccessExpression({
    expression: new Ast.ThisExpression({}),
    name: Result.match(Identifier.makePrivate("count"), {
      onSuccess: (privateName) => privateName,
      onFailure: (error) => assert.fail(error.message)
    })
  }),
  new Ast.ElementAccessExpression({ expression: firstIdentifierReference, argumentExpression: num(0) }),
  new Ast.ElementAccessExpression({
    expression: firstIdentifierReference,
    isOptional: true,
    argumentExpression: str("key")
  }),
  new Ast.CallExpression({
    expression: ident("f"),
    typeArguments: [string],
    arguments: [firstIdentifierReference, new Ast.SpreadElement({ expression: secondIdentifierReference })]
  }),
  new Ast.CallExpression({ expression: ident("f"), isOptional: true, arguments: [] }),
  new Ast.NewExpression({ expression: ident("Map"), typeArguments: [string, number], arguments: [] }),
  new Ast.ImportCall({ argument: str("./module.js") }),
  new Ast.ImportCall({
    argument: str("./data.json"),
    options: objectLiteral(property("with", objectLiteral(property("type", str("json")))))
  }),
  new Ast.MetaProperty({ property: "import.meta" }),
  new Ast.NonNullExpression({ expression: firstIdentifierReference }),
  new Ast.ExpressionWithTypeArguments({ expression: ident("make"), typeArguments: [string] }),
  new Ast.FunctionExpression({ parameters: [param("x")], body: block(ret(ident("x"))) }),
  new Ast.FunctionExpression({ isAsync: true, isGenerator: true, name: id("named"), body: block() }),
  arrow([], num(1)),
  new Ast.ArrowFunction({
    isAsync: true,
    typeParameters: [typeParam("T")],
    parameters: [param("x", ref("T"))],
    type: ref("T"),
    body: ident("x")
  }),
  arrow([param("x")], block(ret(ident("x")))),
  arrow([], objectLiteral(property("a", num(1)))),
  prefix("!", firstIdentifierReference),
  prefix("-", firstIdentifierReference),
  prefix("++", firstIdentifierReference),
  new Ast.PostfixUnaryExpression({ operand: firstIdentifierReference, operator: "--" }),
  new Ast.TypeOfExpression({ expression: firstIdentifierReference }),
  new Ast.VoidExpression({ expression: num(0) }),
  new Ast.DeleteExpression({ expression: dot(firstIdentifierReference, "b") }),
  new Ast.AwaitExpression({ expression: call("f") }),
  binary(firstIdentifierReference, "??", secondIdentifierReference),
  binary(firstIdentifierReference, "instanceof", ident("Date")),
  binary(str("key"), "in", firstIdentifierReference),
  binary(firstIdentifierReference, "??=", secondIdentifierReference),
  binary(firstIdentifierReference, ",", secondIdentifierReference),
  new Ast.ConditionalExpression({
    condition: firstIdentifierReference,
    whenTrue: secondIdentifierReference,
    whenFalse: thirdIdentifierReference
  }),
  new Ast.AsExpression({ expression: firstIdentifierReference, type: string }),
  new Ast.AsExpression({ expression: new Ast.ArrayLiteralExpression({ elements: [num(1)] }), type: "const" }),
  new Ast.SatisfiesExpression({ expression: objectLiteral(), type: ref("Record", string, number) })
]

// Tests run concurrently, so each asserts through its own `expect`.
describe("expressions", () => {
  it("prints every expression node", ({ expect }) => {
    expect(Array.map(everyExpression, (node) => printStatement(node))).toMatchSnapshot()
  })

  it("parses every expression node", ({ expect }) => {
    const generator = new Ast.FunctionExpression({
      isGenerator: true,
      body: block(
        expr(new Ast.YieldExpression({})),
        expr(new Ast.YieldExpression({ expression: firstIdentifierReference })),
        expr(new Ast.YieldExpression({ isDelegate: true, expression: secondIdentifierReference }))
      )
    })
    expect(parses([...Array.map(everyExpression, (node) => printStatement(node)), printStatement(generator)])).toEqual(
      []
    )
  })
})

describe("parentheses", () => {
  const cases: ReadonlyArray<readonly [Ast.Expression, string]> = [
    [
      binary(binary(firstIdentifierReference, "+", secondIdentifierReference), "*", thirdIdentifierReference),
      "(a + b) * c"
    ],
    [
      binary(firstIdentifierReference, "-", binary(secondIdentifierReference, "-", thirdIdentifierReference)),
      "a - (b - c)"
    ],
    [
      binary(binary(firstIdentifierReference, "-", secondIdentifierReference), "-", thirdIdentifierReference),
      "a - b - c"
    ],
    [
      binary(firstIdentifierReference, "**", binary(secondIdentifierReference, "**", thirdIdentifierReference)),
      "a ** b ** c"
    ],
    [
      binary(binary(firstIdentifierReference, "**", secondIdentifierReference), "**", thirdIdentifierReference),
      "(a ** b) ** c"
    ],
    [binary(prefix("-", firstIdentifierReference), "**", secondIdentifierReference), "(-a) ** b"],
    [binary(num(-2), "**", secondIdentifierReference), "(-2) ** b"],
    [binary(firstIdentifierReference, "**", prefix("-", secondIdentifierReference)), "a ** -b"],
    [
      binary(binary(firstIdentifierReference, "||", secondIdentifierReference), "??", thirdIdentifierReference),
      "(a || b) ?? c"
    ],
    [
      binary(firstIdentifierReference, "??", binary(secondIdentifierReference, "&&", thirdIdentifierReference)),
      "a ?? (b && c)"
    ],
    [
      binary(binary(firstIdentifierReference, "??", secondIdentifierReference), "||", thirdIdentifierReference),
      "(a ?? b) || c"
    ],
    [
      binary(binary(firstIdentifierReference, "??", secondIdentifierReference), "??", thirdIdentifierReference),
      "a ?? b ?? c"
    ],
    [
      binary(firstIdentifierReference, "=", binary(secondIdentifierReference, "=", thirdIdentifierReference)),
      "a = b = c"
    ],
    [
      binary(firstIdentifierReference, "=", binary(secondIdentifierReference, ",", thirdIdentifierReference)),
      "a = (b, c)"
    ],
    [prefix("-", prefix("-", firstIdentifierReference)), "-(-a)"],
    [prefix("-", num(-1)), "-(-1)"],
    [prefix("-", prefix("--", firstIdentifierReference)), "-(--a)"],
    [prefix("+", prefix("-", firstIdentifierReference)), "+-a"],
    [prefix("!", binary(firstIdentifierReference, "&&", secondIdentifierReference)), "!(a && b)"],
    [
      new Ast.AwaitExpression({ expression: binary(firstIdentifierReference, "+", secondIdentifierReference) }),
      "await (a + b)"
    ],
    [
      binary(new Ast.AwaitExpression({ expression: firstIdentifierReference }), "+", secondIdentifierReference),
      "await a + b"
    ],
    [dot(binary(firstIdentifierReference, "+", secondIdentifierReference), "c"), "(a + b).c"],
    [dot(num(1), "toString"), "(1).toString"],
    [dot(num(1.5), "toString"), "1.5.toString"],
    [dot(new Ast.AwaitExpression({ expression: firstIdentifierReference }), "b"), "(await a).b"],
    [call(arrow([], firstIdentifierReference)), "(() => a)()"],
    [new Ast.NewExpression({ expression: call("factory"), arguments: [] }), "new (factory())()"],
    [new Ast.NewExpression({ expression: dot(call("f"), "Thing"), arguments: [] }), "new (f().Thing)()"],
    [new Ast.NewExpression({ expression: dot(firstIdentifierReference, "B"), arguments: [] }), "new a.B()"],
    [call(new Ast.NewExpression({ expression: ident("A"), arguments: [] })), "new A()()"],
    [new Ast.NewExpression({ expression: dot(firstIdentifierReference, "B", true), arguments: [] }), "new (a?.B)()"],
    [
      new Ast.ConditionalExpression({
        condition: new Ast.ConditionalExpression({
          condition: firstIdentifierReference,
          whenTrue: secondIdentifierReference,
          whenFalse: thirdIdentifierReference
        }),
        whenTrue: firstIdentifierReference,
        whenFalse: secondIdentifierReference
      }),
      "(a ? b : c) ? a : b"
    ],
    [
      new Ast.ConditionalExpression({
        condition: firstIdentifierReference,
        whenTrue: secondIdentifierReference,
        whenFalse: new Ast.ConditionalExpression({
          condition: firstIdentifierReference,
          whenTrue: secondIdentifierReference,
          whenFalse: thirdIdentifierReference
        })
      }),
      "a ? b : a ? b : c"
    ],
    [
      new Ast.ConditionalExpression({
        condition: binary(firstIdentifierReference, "=", secondIdentifierReference),
        whenTrue: firstIdentifierReference,
        whenFalse: secondIdentifierReference
      }),
      "(a = b) ? a : b"
    ],
    [binary(arrow([], firstIdentifierReference), "||", secondIdentifierReference), "(() => a) || b"],
    [arrow([], binary(firstIdentifierReference, ",", secondIdentifierReference)), "() => (a, b)"],
    [arrow([], dot(objectLiteral(), "x")), "() => ({}.x)"],
    [
      new Ast.AsExpression({
        expression: binary(firstIdentifierReference, "+", secondIdentifierReference),
        type: string
      }),
      "a + b as string"
    ],
    [
      dot(new Ast.AsExpression({ expression: firstIdentifierReference, type: string }), "length"),
      "(a as string).length"
    ],
    [
      new Ast.NonNullExpression({ expression: binary(firstIdentifierReference, "??", secondIdentifierReference) }),
      "(a ?? b)!"
    ],
    [new Ast.PostfixUnaryExpression({ operand: dot(firstIdentifierReference, "b"), operator: "++" }), "a.b++"],
    [
      new Ast.TypeOfExpression({ expression: new Ast.TypeOfExpression({ expression: firstIdentifierReference }) }),
      "typeof typeof a"
    ],
    [call("f", binary(firstIdentifierReference, ",", secondIdentifierReference)), "f((a, b))"],
    [
      new Ast.ArrayLiteralExpression({ elements: [binary(firstIdentifierReference, ",", secondIdentifierReference)] }),
      "[(a, b)]"
    ],
    // `T |` would continue the type, and `T ?` would read as an optional type.
    [
      binary(
        new Ast.AsExpression({ expression: firstIdentifierReference, type: string }),
        "|",
        secondIdentifierReference
      ),
      "(a as string) | b"
    ],
    [
      binary(
        new Ast.AsExpression({ expression: firstIdentifierReference, type: string }),
        "<",
        secondIdentifierReference
      ),
      "(a as string) < b"
    ],
    [
      binary(
        new Ast.AsExpression({ expression: firstIdentifierReference, type: string }),
        "&&",
        secondIdentifierReference
      ),
      "a as string && b"
    ],
    [
      new Ast.ConditionalExpression({
        condition: new Ast.AsExpression({ expression: firstIdentifierReference, type: string }),
        whenTrue: secondIdentifierReference,
        whenFalse: thirdIdentifierReference
      }),
      "(a as string) ? b : c"
    ],
    [
      new Ast.ConditionalExpression({
        condition: binary(
          firstIdentifierReference,
          "&&",
          new Ast.AsExpression({ expression: secondIdentifierReference, type: string })
        ),
        whenTrue: secondIdentifierReference,
        whenFalse: thirdIdentifierReference
      }),
      "(a && b as string) ? b : c"
    ]
  ]

  it("parenthesises exactly where the grammar needs it", ({ expect }) => {
    expect(Array.map(cases, ([node]) => print(node))).toEqual(Array.map(cases, ([, expected]) => expected))
  })

  it("keeps each case's tree through the parser", ({ expect }) => {
    Array.forEach(cases, ([node]) => {
      expect(Tree.parsedTree(printStatement(node))).toEqual(Option.some(Tree.tree(node)))
    })
  })

  it("wraps statements that would start like a block or declaration", ({ expect }) => {
    expect([
      printStatement(objectLiteral(property("a", num(1)))),
      printStatement(dot(objectLiteral(), "x")),
      printStatement(call(new Ast.FunctionExpression({ body: block() }))),
      printStatement(binary(objectLiteral(), "=", firstIdentifierReference)),
      printStatement(
        binary(
          new Ast.ArrayLiteralExpression({ elements: [firstIdentifierReference, secondIdentifierReference] }),
          "=",
          new Ast.ArrayLiteralExpression({ elements: [secondIdentifierReference, firstIdentifierReference] })
        )
      )
    ]).toEqual(["({ a: 1 });", "({}.x);", "(function () {}());", "({} = a);", "[a, b] = [b, a];"])
  })
})

// Builds an expression from a list of choices, so property tests can make
// random trees from a plain array of integers.
const operators = Ast.BinaryOperator.literals.filter(
  (operator) => !operator.endsWith("=") || ["==", "===", "!=", "!==", "<=", ">="].includes(operator)
)
const prefixes: ReadonlyArray<Ast.PrefixUnaryOperator> = ["+", "-", "!", "~"]
const leaves: ReadonlyArray<Ast.Expression> = [
  firstIdentifierReference,
  secondIdentifierReference,
  num(1),
  num(-2),
  objectLiteral(),
  new Ast.FunctionExpression({ body: block() }),
  str("s")
]

const build = (choices: ReadonlyArray<number>, depth: number): readonly [Ast.Expression, ReadonlyArray<number>] => {
  const [choice = 0, ...rest] = choices
  const pick = Math.abs(choice)
  if (depth === 0 || Array.isReadonlyArrayEmpty(rest)) {
    return [leaves[pick % leaves.length] ?? firstIdentifierReference, rest]
  }
  const [left, afterLeft] = build(rest, depth - 1)
  const [right, afterRight] = build(afterLeft, depth - 1)
  const [third, afterThird] = build(afterRight, depth - 1)
  const nodes: Array.NonEmptyReadonlyArray<() => readonly [Ast.Expression, ReadonlyArray<number>]> = [
    () => [binary(left, operators[pick % operators.length] ?? "+", right), afterRight],
    () => [prefix(prefixes[pick % prefixes.length] ?? "-", left), afterLeft],
    () => [new Ast.ConditionalExpression({ condition: left, whenTrue: right, whenFalse: third }), afterThird],
    () => [call(left, right), afterRight],
    () => [dot(left, "p", pick % 2 === 0), afterLeft],
    () => [new Ast.ElementAccessExpression({ expression: left, argumentExpression: right }), afterRight],
    () => [new Ast.ArrowFunction({ isAsync: true, body: left }), afterLeft],
    () => [new Ast.AwaitExpression({ expression: left }), afterLeft],
    () => [new Ast.TypeOfExpression({ expression: left }), afterLeft],
    () => [new Ast.AsExpression({ expression: left, type: string }), afterLeft],
    () => [new Ast.NonNullExpression({ expression: left }), afterLeft],
    () => [new Ast.NewExpression({ expression: left, arguments: [right] }), afterRight],
    () => [binary(firstIdentifierReference, "=", left), afterLeft],
    () => [new Ast.PostfixUnaryExpression({ operand: dot(left, "q"), operator: "++" }), afterLeft]
  ]
  const [first, ...others] = nodes
  return (others[(Math.floor(pick / 7) % nodes.length) - 1] ?? first)()
}

describe("random trees", () => {
  it.prop(
    "keep their shape through printing and parsing",
    [Schema.Array(Schema.Int)],
    ([choices]) => {
      const [node] = build(choices, 4)
      const printed = printStatement(node, 1000)
      return Option.contains(Tree.parsedTree(printed), Tree.tree(node)) && Array.isReadonlyArrayEmpty(parses([printed]))
    },
    { arbitrary: { runs: 500 } }
  )
})

const long = (index: number) => ident(`someRatherLongName${index}`)

describe("layout", () => {
  it("breaks long binary chains after each operator", ({ expect }) => {
    const start: Ast.Expression = long(1)
    const chain = Array.reduce(Array.range(2, 6), start, (left, index): Ast.Expression =>
      binary(left, "&&", long(index))
    )
    expect(printStatement(chain)).toMatchSnapshot()
  })

  it("breaks long argument lists, and hugs a last callback", ({ expect }) => {
    expect(printStatement(call("process", ...Array.map(Array.range(1, 4), long)))).toMatchSnapshot()
    expect(
      printStatement(
        call(
          dot(ident("items"), "forEach"),
          arrow([param("item")], block(expr(call(dot(ident("console"), "log"), ident("item")))))
        )
      )
    ).toMatchSnapshot()
  })

  it("breaks long member chains before each dot", ({ expect }) => {
    const chain = call(
      dot(call(dot(call(dot(ident("items"), "filter"), long(1)), "map"), long(2)), "reduce"),
      long(3),
      num(0)
    )
    expect(printStatement(chain)).toMatchSnapshot()
    expect(printStatement(call(dot(call(dot(ident("a"), "b")), "c")))).toBe("a.b().c();")
    const factory = call(
      dot(call(dot(call(dot(ident("Schema"), "Struct"), long(1)), "pipe"), long(2)), "annotate"),
      long(3)
    )
    expect(printStatement(factory)).toMatchSnapshot()
  })

  it("breaks long conditionals before ? and :", ({ expect }) => {
    expect(
      printStatement(new Ast.ConditionalExpression({ condition: long(1), whenTrue: long(2), whenFalse: long(3) }), 40)
    ).toMatchSnapshot()
  })

  it("breaks long objects and arrays one item per line with trailing commas", ({ expect }) => {
    expect(
      printStatement(objectLiteral(...Array.map(Array.range(1, 4), (index) => property(`key${index}`, long(index)))))
    ).toMatchSnapshot()
    expect(
      printStatement(new Ast.ArrayLiteralExpression({ elements: Array.map(Array.range(1, 4), long) }))
    ).toMatchSnapshot()
  })
})

describe("arrow functions", () => {
  it("adds a comma after a lone type parameter, for TSX", ({ expect }) => {
    expect(
      print(
        new Ast.ArrowFunction({
          typeParameters: [typeParam("T")],
          parameters: [param("x", ref("T"))],
          body: ident("x")
        })
      )
    ).toBe("<T,>(x: T) => x")
    expect(print(new Ast.ArrowFunction({ typeParameters: [typeParam("T", string)], body: ident("x") }))).toBe(
      "<T extends string>() => x"
    )
  })

  it("prints destructured and defaulted parameters", ({ expect }) => {
    const pattern = new Ast.ObjectBindingPattern({
      elements: [
        new Ast.BindingElement({ name: id("a") }),
        new Ast.BindingElement({ propertyName: name("b"), name: id("c"), initializer: num(1) }),
        new Ast.BindingElement({ isRest: true, name: id("rest") })
      ]
    })
    const node = arrow(
      [
        new Ast.Parameter({ name: pattern, type: ref("Props") }),
        new Ast.Parameter({ name: id("n"), initializer: num(0) })
      ],
      ident("a")
    )
    expect(print(node)).toBe("({ a, b: c = 1, ...rest }: Props, n = 0) => a")
    expect(parses([printStatement(node)])).toEqual([])
  })
})

describe("types in expressions", () => {
  it("prints array types in assertions", ({ expect }) => {
    expect(print(new Ast.AsExpression({ expression: firstIdentifierReference, type: array(string) }))).toBe(
      "a as string[]"
    )
  })
})
