import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-csharp/Literal"
import * as CSharpPrinter from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as P from "effect/Predicate"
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
const [a, b, c, x, xs] = Arr.map(["a", "b", "c", "x", "xs"], ref)

// Integer operators whose results C# and JavaScript agree on for small ints.
const arithmetic: ReadonlyArray<Ast.BinaryOperator> = ["*", "/", "%", "+", "-", "<<", ">>", "&", "^", "|"]

const operations = {
  "*": (l: number, r: number) => l * r,
  "/": (l: number, r: number) => Math.trunc(l / r),
  "%": (l: number, r: number) => l % r,
  "+": (l: number, r: number) => l + r,
  "-": (l: number, r: number) => l - r,
  "<<": (l: number, r: number) => l << r,
  ">>": (l: number, r: number) => l >> r,
  "&": (l: number, r: number) => l & r,
  "^": (l: number, r: number) => l ^ r,
  "|": (l: number, r: number) => l | r
}

type Arithmetic = keyof typeof operations

const isArithmetic = (operator: Ast.BinaryOperator): operator is Arithmetic => P.hasProperty(operations, operator)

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
const nestings = Arr.flatMap(arithmetic, (outer) =>
  Arr.flatMap(arithmetic, (inner) => [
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
  new Ast.Cast({ type: named("A"), expression: prefix("-", b) }),
  new Ast.Cast({ type: int, expression: num(-1) }),
  new Ast.Cast({ type: named("A"), expression: prefix("&", b) }),
  new Ast.Cast({ type: named("A"), expression: new Ast.CollectionExpression({ elements: [b] }) }),
  new Ast.Cast({ type: int, expression: binary(a, "+", b) }),
  member(new Ast.Cast({ type: named("A"), expression: b }), "Length"),
  // Generic ambiguities.
  call("F", binary(a, "<", b), binary(c, ">", new Ast.Parenthesized({ expression: x }))),
  binary(binary(a, "<", b), ">", new Ast.Parenthesized({ expression: c })),
  // `is` before `?`.
  new Ast.Conditional({
    condition: new Ast.IsPattern({ expression: x, pattern: new Ast.TypePattern({ type: int }) }),
    whenTrue: a,
    whenFalse: b
  }),
  new Ast.Conditional({
    condition: a,
    whenTrue: b,
    whenFalse: new Ast.Conditional({ condition: c, whenTrue: x, whenFalse: num(0) })
  }),
  new Ast.Conditional({
    condition: new Ast.Conditional({ condition: a, whenTrue: b, whenFalse: c }),
    whenTrue: x,
    whenFalse: num(0)
  }),
  binary(a, "??", binary(b, "??", c)),
  binary(binary(a, "??", b), "??", c),
  binary(a, "??", new Ast.ThrowExpression({ expression: new Ast.ObjectCreation({ type: named("System.Exception") }) })),
  assign(a, assign(b, c)),
  assign(member(a, "Count"), num(1), "+="),
  assign(a, b, "??="),
  postfix("!", member(a, "b", "?.")),
  member(postfix("!", a), "b"),
  member(member(a, "b", "?."), "c"),
  new Ast.ElementAccess({
    expression: a,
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
  new Ast.Await({ expression: call(member(a, "ReadAsync")) }),
  new Ast.Range({ start: num(1), end: prefix("^", num(1)) }),
  new Ast.Range({ end: binary(a, "+", num(1)) }),
  new Ast.Range({}),
  new Ast.CollectionExpression({
    elements: [num(1), new Ast.Spread({ expression: xs }), new Ast.Spread({ expression: binary(a, "??", b) })]
  }),
  new Ast.CollectionExpression({}),
  call(member(lambda([parameter("n")], binary(ref("n"), "*", num(2))), "Invoke"), num(3)),
  lambda([parameter("n")], binary(ref("n"), "+", num(1))),
  lambda([parameter("a", int), parameter("b", int)], binary(a, "+", b)),
  new Ast.Lambda({
    modifiers: ["async"],
    parameters: [],
    body: block(exprStatement(new Ast.Await({ expression: call("Run") })))
  }),
  new Ast.Lambda({ modifiers: ["static"], returnType: int, parameters: [parameter("x")], body: x }),
  new Ast.AnonymousMethod({ parameters: [parameter("x", int)], body: block(returns(x)) }),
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
    expression: a,
    initializer: new Ast.Initializer({ kind: "object", expressions: [assign(ref("X"), num(1))] })
  }),
  new Ast.TypeOf({ type: named("Dictionary", new Ast.OmittedTypeArgument({}), new Ast.OmittedTypeArgument({})) }),
  new Ast.SizeOf({ type: int }),
  new Ast.NameOf({ expression: member(a, "b") }),
  new Ast.Default({ type: nullable(int) }),
  new Ast.Default({}),
  new Ast.CheckedExpression({ kind: "checked", expression: binary(a, "*", b) }),
  new Ast.Tuple({
    arguments: [
      new Ast.Argument({ refKind: "none", expression: num(1) }),
      new Ast.Argument({ name: id("Name"), refKind: "none", expression: Literal.string("x") })
    ]
  }),
  new Ast.Invocation({
    expression: ref("TryParse"),
    arguments: [
      ...args([Literal.string("1"), x]),
      new Ast.Argument({
        refKind: "out",
        expression: new Ast.DeclarationExpression({ type: "var", designation: id("value") })
      }),
      new Ast.Argument({ name: id("count"), refKind: "ref", expression: c })
    ]
  }),
  new Ast.As({ expression: binary(a, "??", b), type: string }),
  binary(new Ast.As({ expression: a, type: string }), "??", Literal.string("")),
  new Ast.SwitchExpression({
    expression: binary(a, "+", b),
    arms: [
      new Ast.SwitchArm({
        pattern: new Ast.RelationalPattern({ operator: "<", expression: num(0) }),
        expression: Literal.string("negative")
      }),
      new Ast.SwitchArm({
        pattern: new Ast.ConstantPattern({ expression: num(0) }),
        whenClause: c,
        expression: Literal.string("zero")
      }),
      new Ast.SwitchArm({ pattern: new Ast.DiscardPattern({}), expression: Literal.string("positive") })
    ]
  }),
  member(
    new Ast.SwitchExpression({
      expression: a,
      arms: [new Ast.SwitchArm({ pattern: new Ast.DiscardPattern({}), expression: b })]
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
    expect(Arr.map([...nestings.slice(0, 8), ...unaryCases], print)).toMatchSnapshot()
  })

  it("prints the cases the grammar makes ambiguous, and every expression kind", ({ expect }) => {
    expect(Arr.map(showcase, print)).toMatchSnapshot()
  })

  it("prints interpolated strings in every form", ({ expect }) => {
    expect(
      Arr.map(Literal.StringForm.literals, (form) =>
        Arr.map(interpolations, ([contents]) => print(interpolated(form, contents)))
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
  Arr.map(Arr.fromIterable(text), (char) => char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")).join(" ")

// A program printing each expression on its own line.
const program = (expressions: ReadonlyArray<Ast.Expression>): string =>
  Arr.map(expressions, (expression) => `System.Console.WriteLine(${print(expression)});`).join("\n")

layer(NodeServices.layer)("expressions under Roslyn", (roslyn) => {
  roslyn.effect("evaluates every operator nesting as written", (ctx) =>
    Roslyn.expectOutput(
      ctx,
      program([...nestings, ...unaryCases]),
      Arr.map([...nestings, ...unaryCases], (node) => `${evaluate(node)}\n`).join("")
    )
  )

  roslyn.effect("parses every expression kind", (ctx) =>
    Roslyn.expectParses(
      ctx,
      Printer.print(
        Doc.join(
          Arr.map(showcase, (expression, i) =>
            Doc.concat(Doc.text(`var v${i} = `), CSharpPrinter.expression(expression), Doc.text(";"))
          ),
          Doc.hardline
        )
      )
    )
  )

  roslyn.effect("writes interpolated strings that print back their text in every form", (ctx) => {
    const cases = Arr.flatMap(Literal.StringForm.literals, (form) =>
      Arr.map(interpolations, ([contents, expected]) => [interpolated(form, contents), expected] as const)
    )
    const source = Printer.print(
      Doc.join(
        Arr.map(cases, ([node]) =>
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
      Arr.map(cases, ([, expected]) => `${units(expected)}\n`).join("")
    )
  })
})
