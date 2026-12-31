import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-csharp/Literal"
import * as CSharpPrinter from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import {
  args,
  array,
  assign,
  binary,
  block,
  call,
  exprStatement,
  id,
  int,
  lambda,
  member,
  named,
  nullable,
  parameter,
  postfix,
  prefix,
  ref,
  returns,
  string
} from "./utils/Build.ts"
import * as Roslyn from "./utils/Roslyn.ts"

const print = (node: Ast.Expression): string => Printer.print(CSharpPrinter.expression(node))
const num = (value: number): Ast.Expression => Literal.integer(BigInt(value))
const [firstIdentifierName, secondIdentifierName, thirdIdentifierName, fourthIdentifierName, xs] = Array.map(
  ["a", "b", "c", "x", "xs"],
  ref
)

// Integer operators whose results C# and JavaScript agree on for small ints.
const arithmetic: ReadonlyArray<Ast.BinaryOperator> = ["*", "/", "%", "+", "-", "<<", ">>", "&", "^", "|"]

const operations = {
  "*": (left: number, right: number) => left * right,
  "/": (left: number, right: number) => Math.trunc(left / right),
  "%": (left: number, right: number) => left % right,
  "+": (left: number, right: number) => left + right,
  "-": (left: number, right: number) => left - right,
  "<<": (left: number, right: number) => left << right,
  ">>": (left: number, right: number) => left >> right,
  "&": (left: number, right: number) => left & right,
  "^": (left: number, right: number) => left ^ right,
  "|": (left: number, right: number) => left | right
}

type Arithmetic = keyof typeof operations

const isArithmetic = (operator: Ast.BinaryOperator): operator is Arithmetic =>
  Predicate.hasProperty(operations, operator)

// What C# prints for an expression built from the operators above.
const evaluate = (node: Ast.Expression): number =>
  Match.value(node).pipe(
    Match.tag("Binary", (binaryNode) =>
      isArithmetic(binaryNode.operator)
        ? operations[binaryNode.operator](evaluate(binaryNode.left), evaluate(binaryNode.right))
        : Number.NaN
    ),
    Match.tag("PrefixUnary", (unary) => (unary.operator === "-" ? -evaluate(unary.operand) : ~evaluate(unary.operand))),
    Match.tag("IntegerConstant", (literal) => Number(literal.value.value)),
    Match.orElse(() => Number.NaN)
  )

// Every pair of operators, nested both ways. No right operand is zero, which
// C# refuses to divide by when it's constant.
const nestings = Array.flatMap(arithmetic, (outer) =>
  Array.flatMap(arithmetic, (inner) => [
    binary(binary(num(7), inner, num(3)), outer, num(2)),
    binary(num(7), outer, binary(num(7), inner, num(2)))
  ])
)

const unaryCases = [
  prefix("-", binary(num(7), "-", num(3))),
  prefix("-", prefix("-", num(4))),
  prefix("-", num(-4)),
  prefix("~", binary(num(6), "&", num(3))),
  binary(prefix("-", num(3)), "*", num(2)),
  binary(num(8), "-", prefix("-", num(2))),
  binary(num(8), "-", num(-2))
]

const showcase: ReadonlyArray<Ast.Expression> = [
  // Casts of operands that start with an operator that has a binary form.
  new Ast.Cast({ type: named("A"), expression: prefix("-", secondIdentifierName) }),
  new Ast.Cast({ type: int, expression: num(-1) }),
  new Ast.Cast({ type: named("A"), expression: prefix("&", secondIdentifierName) }),
  new Ast.Cast({ type: named("A"), expression: new Ast.CollectionExpression({ elements: [secondIdentifierName] }) }),
  new Ast.Cast({ type: int, expression: binary(firstIdentifierName, "+", secondIdentifierName) }),
  member(new Ast.Cast({ type: named("A"), expression: secondIdentifierName }), "Length"),
  // Generic ambiguities.
  call(
    "F",
    binary(firstIdentifierName, "<", secondIdentifierName),
    binary(thirdIdentifierName, ">", new Ast.Parenthesized({ expression: fourthIdentifierName }))
  ),
  binary(
    binary(firstIdentifierName, "<", secondIdentifierName),
    ">",
    new Ast.Parenthesized({ expression: thirdIdentifierName })
  ),
  // `is` before `?`.
  new Ast.Conditional({
    condition: new Ast.IsPattern({ expression: fourthIdentifierName, pattern: new Ast.TypePattern({ type: int }) }),
    whenTrue: firstIdentifierName,
    whenFalse: secondIdentifierName
  }),
  new Ast.Conditional({
    condition: firstIdentifierName,
    whenTrue: secondIdentifierName,
    whenFalse: new Ast.Conditional({
      condition: thirdIdentifierName,
      whenTrue: fourthIdentifierName,
      whenFalse: num(0)
    })
  }),
  new Ast.Conditional({
    condition: new Ast.Conditional({
      condition: firstIdentifierName,
      whenTrue: secondIdentifierName,
      whenFalse: thirdIdentifierName
    }),
    whenTrue: fourthIdentifierName,
    whenFalse: num(0)
  }),
  binary(firstIdentifierName, "??", binary(secondIdentifierName, "??", thirdIdentifierName)),
  binary(binary(firstIdentifierName, "??", secondIdentifierName), "??", thirdIdentifierName),
  binary(
    firstIdentifierName,
    "??",
    new Ast.ThrowExpression({ expression: new Ast.ObjectCreation({ type: named("System.Exception") }) })
  ),
  assign(firstIdentifierName, assign(secondIdentifierName, thirdIdentifierName)),
  assign(member(firstIdentifierName, "Count"), num(1), "+="),
  assign(firstIdentifierName, secondIdentifierName, "??="),
  postfix("!", member(firstIdentifierName, "b", "?.")),
  member(postfix("!", firstIdentifierName), "b"),
  member(member(firstIdentifierName, "b", "?."), "c"),
  new Ast.ElementAccess({
    expression: firstIdentifierName,
    isConditional: true,
    arguments: [new Ast.Argument({ refKind: "none", expression: num(0) })]
  }),
  new Ast.ElementAccess({
    expression: new Ast.ArrayCreation({ type: array(int, 1), sizes: [num(3)] }),
    isConditional: false,
    arguments: [new Ast.Argument({ refKind: "none", expression: num(0) })]
  }),
  new Ast.ArrayCreation({ type: array(array(int, 1), 2), sizes: [num(2), num(3)] }),
  new Ast.ArrayCreation({
    type: array(int, 1),
    initializer: new Ast.Initializer({ kind: "array", expressions: [num(1), num(2)] })
  }),
  new Ast.ImplicitArrayCreation({
    dimensions: 1,
    initializer: new Ast.Initializer({ kind: "array", expressions: [num(1)] })
  }),
  member(prefix("-", num(5)), "ToString"),
  member(new Ast.Await({ expression: call("GetAsync") }), "Result"),
  new Ast.Await({ expression: call(member(firstIdentifierName, "ReadAsync")) }),
  new Ast.Range({ start: num(1), end: prefix("^", num(1)) }),
  new Ast.Range({ end: binary(firstIdentifierName, "+", num(1)) }),
  new Ast.Range({}),
  new Ast.CollectionExpression({
    elements: [
      num(1),
      new Ast.Spread({ expression: xs }),
      new Ast.Spread({ expression: binary(firstIdentifierName, "??", secondIdentifierName) })
    ]
  }),
  new Ast.CollectionExpression({}),
  call(member(lambda([parameter("n")], binary(ref("n"), "*", num(2))), "Invoke"), num(3)),
  lambda([parameter("n")], binary(ref("n"), "+", num(1))),
  lambda([parameter("a", int), parameter("b", int)], binary(firstIdentifierName, "+", secondIdentifierName)),
  new Ast.Lambda({
    modifiers: ["async"],
    parameters: [],
    body: block(exprStatement(new Ast.Await({ expression: call("Run") })))
  }),
  new Ast.Lambda({ modifiers: ["static"], returnType: int, parameters: [parameter("x")], body: fourthIdentifierName }),
  new Ast.AnonymousMethod({ parameters: [parameter("x", int)], body: block(returns(fourthIdentifierName)) }),
  new Ast.AnonymousMethod({ body: block() }),
  new Ast.ObjectCreation({ type: named("List", int), arguments: [] }),
  new Ast.ObjectCreation({
    type: named("Person"),
    initializer: new Ast.Initializer({
      kind: "object",
      expressions: [assign(ref("Name"), Literal.string("Ada")), assign(ref("Age"), num(36))]
    })
  }),
  new Ast.ObjectCreation({
    type: named("Dictionary", string, int),
    initializer: new Ast.Initializer({
      kind: "collection",
      expressions: [
        new Ast.Initializer({ kind: "complex", expressions: [Literal.string("one"), num(1)] }),
        new Ast.Initializer({ kind: "complex", expressions: [Literal.string("two"), num(2)] })
      ]
    })
  }),
  new Ast.ImplicitObjectCreation({ arguments: [new Ast.Argument({ refKind: "none", expression: num(1) })] }),
  new Ast.With({
    expression: firstIdentifierName,
    initializer: new Ast.Initializer({ kind: "object", expressions: [assign(ref("X"), num(1))] })
  }),
  new Ast.TypeOf({ type: named("Dictionary", new Ast.OmittedTypeArgument({}), new Ast.OmittedTypeArgument({})) }),
  new Ast.SizeOf({ type: int }),
  new Ast.NameOf({ expression: member(firstIdentifierName, "b") }),
  new Ast.Default({ type: nullable(int) }),
  new Ast.Default({}),
  new Ast.CheckedExpression({ kind: "checked", expression: binary(firstIdentifierName, "*", secondIdentifierName) }),
  new Ast.Tuple({
    arguments: [
      new Ast.Argument({ refKind: "none", expression: num(1) }),
      new Ast.Argument({ name: id("Name"), refKind: "none", expression: Literal.string("x") })
    ]
  }),
  new Ast.Invocation({
    expression: ref("TryParse"),
    arguments: [
      ...args([Literal.string("1"), fourthIdentifierName]),
      new Ast.Argument({
        refKind: "out",
        expression: new Ast.DeclarationExpression({ type: "var", designation: id("value") })
      }),
      new Ast.Argument({ name: id("count"), refKind: "ref", expression: thirdIdentifierName })
    ]
  }),
  new Ast.As({ expression: binary(firstIdentifierName, "??", secondIdentifierName), type: string }),
  binary(new Ast.As({ expression: firstIdentifierName, type: string }), "??", Literal.string("")),
  new Ast.SwitchExpression({
    expression: binary(firstIdentifierName, "+", secondIdentifierName),
    arms: [
      new Ast.SwitchArm({
        pattern: new Ast.RelationalPattern({ operator: "<", expression: num(0) }),
        expression: Literal.string("negative")
      }),
      new Ast.SwitchArm({
        pattern: new Ast.ConstantPattern({ expression: num(0) }),
        whenClause: thirdIdentifierName,
        expression: Literal.string("zero")
      }),
      new Ast.SwitchArm({ pattern: new Ast.DiscardPattern({}), expression: Literal.string("positive") })
    ]
  }),
  member(
    new Ast.SwitchExpression({
      expression: firstIdentifierName,
      arms: [new Ast.SwitchArm({ pattern: new Ast.DiscardPattern({}), expression: secondIdentifierName })]
    }),
    "Length"
  )
]

// Interpolated strings with the text each form has to take care with.
const interpolations: ReadonlyArray<readonly [ReadonlyArray<string | Ast.Interpolation>, string]> = [
  [["plain ", new Ast.Interpolation({ expression: num(1) }), " text"], "plain 1 text"],
  [
    ['quotes " and {braces} and \\ ', new Ast.Interpolation({ expression: num(2), alignment: num(4) }), "|"],
    'quotes " and {braces} and \\    2|'
  ],
  [["{{", new Ast.Interpolation({ expression: num(3), format: "D3" }), "}}"], "{{003}}"],
  [
    [
      "cond ",
      new Ast.Interpolation({
        expression: new Ast.Conditional({ condition: Literal.boolean(true), whenTrue: num(1), whenFalse: num(0) })
      })
    ],
    "cond 1"
  ],
  [["line one\nline ", new Ast.Interpolation({ expression: num(2) }), "\n"], "line one\nline 2\n"],
  [['"', new Ast.Interpolation({ expression: Literal.string("nested") }), '"'], '"nested"'],
  [["tab\tnul\0"], "tab\tnul\0"]
]

const interpolated = (form: Literal.StringForm, contents: ReadonlyArray<string | Ast.Interpolation>) =>
  new Ast.InterpolatedString({ form, contents })

describe("Printer.expression", () => {
  it("parenthesises operator pairs exactly where precedence needs it", ({ expect }) => {
    expect(Array.map([...nestings.slice(0, 8), ...unaryCases], print)).toMatchSnapshot()
  })

  it("prints the cases the grammar makes ambiguous, and every expression kind", ({ expect }) => {
    expect(Array.map(showcase, print)).toMatchSnapshot()
  })

  it("prints interpolated strings in every form", ({ expect }) => {
    expect(
      Array.map(Literal.StringForm.literals, (form) =>
        Array.map(interpolations, ([contents]) => print(interpolated(form, contents)))
      )
    ).toMatchSnapshot()
  })

  it("breaks long calls and binary chains", ({ expect }) => {
    const long = call(
      member(ref("builder"), "Append"),
      binary(binary(ref("firstValue"), "+", ref("secondValue")), "*", ref("thirdValue")),
      Literal.string("a fairly long string argument")
    )
    expect(Printer.print(CSharpPrinter.expression(long), { width: 40 })).toMatchSnapshot()
  })
})

// The UTF-16 code units of a string, as C# prints them below.
const units = (text: string): string =>
  Array.map(Array.fromIterable(text), (char) => char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")).join(
    " "
  )

// A program printing each expression on its own line.
const program = (expressions: ReadonlyArray<Ast.Expression>): string =>
  Array.map(expressions, (expression) => `System.Console.WriteLine(${print(expression)});`).join("\n")

layer(NodeServices.layer)("expressions under Roslyn", (roslyn) => {
  roslyn.effect("evaluates every operator nesting as written", (ctx) =>
    Roslyn.expectOutput(
      ctx,
      program([...nestings, ...unaryCases]),
      Array.map([...nestings, ...unaryCases], (node) => `${evaluate(node)}\n`).join("")
    )
  )

  roslyn.effect("parses every expression kind", (ctx) =>
    Roslyn.expectParses(
      ctx,
      Printer.print(
        Doc.join(
          Array.map(showcase, (expression, index) =>
            Doc.concat(Doc.text(`var v${index} = `), CSharpPrinter.expression(expression), Doc.text(";"))
          ),
          Doc.hardline
        )
      )
    )
  )

  roslyn.effect("writes interpolated strings that print back their text in every form", (ctx) => {
    const cases = Array.flatMap(Literal.StringForm.literals, (form) =>
      Array.map(interpolations, ([contents, expected]) => [interpolated(form, contents), expected] as const)
    )
    const source = Printer.print(
      Doc.join(
        Array.map(cases, ([node]) =>
          Doc.concat(Doc.text("Show("), Doc.indent(CSharpPrinter.expression(node)), Doc.text(");"))
        ),
        Doc.hardline
      )
    )
    const show =
      'static void Show(string s) => System.Console.WriteLine(string.Join(" ", System.Linq.Enumerable.Select(s, c => ((int)c).ToString("X4"))));'
    return Roslyn.expectOutput(
      ctx,
      `${source}\n${show}`,
      Array.map(cases, ([, expected]) => `${units(expected)}\n`).join("")
    )
  })
})
