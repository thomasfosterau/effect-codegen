import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-kotlin/Literal"
import * as Printer from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Arr from "effect/Array"
import * as P from "effect/Predicate"
import {
  binary,
  block,
  call,
  dot,
  id,
  ifElse,
  int,
  lambda,
  name,
  nullable,
  postfix,
  prefix,
  returns,
  type,
  val
} from "./utils/Build.ts"
import * as KotlinSyntax from "./utils/KotlinSyntax.ts"

const print = (node: Ast.Expression, width?: number): string =>
  CorePrinter.print(Printer.expression(node), width === undefined ? {} : { width })

const printStatement = (node: Ast.Statement, width?: number): string =>
  CorePrinter.print(Printer.statement(node), width === undefined ? {} : { width })

const [a, b, c, x] = [name("a"), name("b"), name("c"), name("x")]

// One operator from each precedence level, tightest first.
const levels = ["*", "+", "..", "shl", "?:", "in", "<", "==", "&&", "||"]

// Each pair of levels, nested both ways: `(a inner b) outer c` and
// `a outer (b inner c)`, parenthesised only where Kotlin needs it.
const pairs = Arr.flatMap(levels, (outer) =>
  Arr.flatMap(levels, (inner) => [binary(binary(a, inner, b), outer, c), binary(a, outer, binary(b, inner, c))])
)

const expressions: ReadonlyArray<readonly [Ast.Expression, string]> = [
  // Associativity
  [binary(binary(a, "-", b), "-", c), "a - b - c"],
  [binary(a, "-", binary(b, "-", c)), "a - (b - c)"],
  [binary(binary(a, "<", b), "<", c), "(a < b) < c"],
  [binary(a, "<", binary(b, "<", c)), "a < (b < c)"],
  [binary(binary(a, "..", b), "..", c), "a..b..c"],
  [binary(a, "..<", binary(b, "+", c)), "a..<b + c"],
  // Prefix and postfix
  [prefix("-", prefix("-", x)), "-(-x)"],
  [prefix("!", prefix("!", x)), "!(!x)"],
  [prefix("-", int(-1)), "-(-1)"],
  [prefix("-", binary(a, "+", b)), "-(a + b)"],
  [prefix("!", postfix("!!", x)), "!x!!"],
  [postfix("!!", prefix("-", x)), "(-x)!!"],
  [postfix("++", dot(x, "count")), "x.count++"],
  [binary(a, "-", int(-1)), "a - -1"],
  [dot(int(-1), call("toString")), "(-1).toString()"],
  [dot(prefix("-", x), "absoluteValue"), "(-x).absoluteValue"],
  [dot(binary(a, "+", b), call("plus", [c])), "(a + b).plus(c)"],
  [new Ast.ArrayAccessExpression({ array: binary(a, "?:", b), indices: [int(0), x] }), "(a ?: b)[0, x]"],
  // Type checks and casts
  [new Ast.AsExpression({ left: binary(a, "+", b), isSafe: false, type: type("Int") }), "(a + b) as Int"],
  [new Ast.AsExpression({ left: prefix("-", x), isSafe: true, type: nullable(type("Int")) }), "-x as? Int?"],
  [binary(new Ast.AsExpression({ left: a, isSafe: false, type: type("Int") }), "*", b), "a as Int * b"],
  [binary(new Ast.AsExpression({ left: a, isSafe: false, type: type("Int") }), "<", b), "(a as Int) < b"],
  [binary(new Ast.IsExpression({ left: a, isNegated: true, type: type("String") }), "&&", b), "a !is String && b"],
  [new Ast.IsExpression({ left: binary(a, "?:", b), isNegated: false, type: type("String") }), "a ?: b is String"],
  [binary(new Ast.IsExpression({ left: a, isNegated: false, type: type("String") }), "?:", b), "(a is String) ?: b"],
  // Expressions that run on to the right
  [binary(ifElse(a, b, c), "+", int(1)), "(if (a) b else c) + 1"],
  [binary(int(1), "+", ifElse(a, b, c)), "1 + if (a) b else c"],
  [binary(a, "?:", returns()), "a ?: return"],
  [binary(binary(a, "?:", returns()), "?:", b), "a ?: (return) ?: b"],
  [
    binary(a, "?:", new Ast.ThrowExpression({ expression: call("IllegalStateException") })),
    "a ?: throw IllegalStateException()"
  ],
  [ifElse(a, ifElse(b, c), x), "if (a) (if (b) c) else x"],
  [ifElse(a, ifElse(b, c, x), int(1)), "if (a) if (b) c else x else 1"],
  [ifElse(a, b, ifElse(c, x, int(1))), "if (a) b else if (c) x else 1"],
  [ifElse(a, returns(binary(b, "+", c)), x), "if (a) return b + c else x"],
  [dot(ifElse(a, b, c), "size"), "(if (a) b else c).size"],
  // Calls and lambdas
  [call("f"), "f()"],
  [call("f", [a, ["name", b]]), "f(a, name = b)"],
  [call("run", [], lambda([])), "run {}"],
  [call("map", [], lambda([], binary(name("it"), "*", int(2)))), "map { it * 2 }"],
  [call("fold", [int(0)], lambda(["acc", "n"], binary(name("acc"), "+", name("n")))), "fold(0) { acc, n -> acc + n }"],
  [
    new Ast.CallExpression({
      callee: name("forEach"),
      typeArguments: [],
      arguments: [],
      trailingLambda: new Ast.LabeledExpression({
        label: id("loop"),
        expression: lambda([], new Ast.ReturnExpression({ label: id("loop") }))
      })
    }),
    "forEach loop@{ return@loop }"
  ],
  [
    new Ast.CallExpression({
      callee: name("listOf"),
      typeArguments: [new Ast.TypeProjection({ variance: "invariant", type: type("Int") })],
      arguments: [new Ast.ValueArgument({ isSpread: true, expression: x })]
    }),
    "listOf<Int>(*x)"
  ],
  [call(lambda([], x)), "{ x }()"],
  [call(binary(a, "?:", b)), "(a ?: b)()"],
  [dot(a, call("let", [], lambda(["it"], x)), "?."), "a?.let { it -> x }"],
  [dot(dot(new Ast.ThisExpression({ label: id("Outer") }), "a"), "b"), "this@Outer.a.b"],
  [dot(new Ast.SuperExpression({}), call("toString")), "super.toString()"],
  // Constants
  [Literal.char("'"), "'\\''"],
  [Literal.float(1.5, { type: "Float" }), "1.5f"],
  [Literal.nullConstant, "null"]
]

const template = (raw: boolean, ...entries: ReadonlyArray<string | Ast.Expression>): Ast.StringTemplate =>
  new Ast.StringTemplate({
    raw,
    entries: Arr.map(entries, (entry) =>
      P.isString(entry)
        ? new CoreLiteral.StringLiteral({ value: entry })
        : P.isTagged(entry, "NameReference")
          ? new Ast.SimpleNameStringTemplateEntry({ name: entry.name })
          : new Ast.BlockStringTemplateEntry({ expression: entry })
    )
  })

const templates: ReadonlyArray<readonly [Ast.StringTemplate, string]> = [
  [template(false, "Hello, ", name("name"), "!"), '"Hello, $name!"'],
  [template(false, name("count"), "th"), '"${count}th"'],
  [template(false, name("count"), " items"), '"$count items"'],
  [template(false, name("object"), "."), '"${`object`}."'],
  [template(false, "a", "b", name("c")), '"ab$c"'],
  [template(false, "sum: ", binary(a, "+", b)), '"sum: ${a + b}"'],
  [template(false, "$", name("x"), '"'), '"\\$$x\\""'],
  [template(true, name("x"), '"', '""', ""), '"""$x""${\'"\'}"""'],
  [template(true, 'a"', name("x")), '"""a"$x"""'],
  [template(true, "line\n", name("x"), "$y"), '"""line\n$x${\'$\'}y"""']
]

describe("expressions", () => {
  it("prints each expression with the parentheses it needs", ({ expect }) => {
    expect(Arr.map(expressions, ([node]) => print(node))).toEqual(Arr.map(expressions, ([, printed]) => printed))
  })

  it("parenthesises each pair of operator levels", ({ expect }) => {
    expect(Arr.map(pairs, (node) => print(node))).toMatchSnapshot()
  })

  it("prints string templates", ({ expect }) => {
    expect(Arr.map(templates, ([node]) => print(node))).toEqual(Arr.map(templates, ([, printed]) => printed))
  })

  it("breaks long expressions after operators and before calls in a chain", ({ expect }) => {
    const sum = Arr.reduce(
      ["first", "second", "third", "fourth", "fifth"],
      name("zeroth"),
      (left: Ast.Expression, next) => binary(left, "+", name(`${next}Value`))
    )
    const chain = dot(
      dot(
        dot(name("items"), call("filter", [], lambda([], name("isVisible")))),
        call("map", [], lambda([], name("label")))
      ),
      call("joinToString", [Ast.string(", ")])
    )
    const nested = call(
      "Column",
      [["modifier", dot(name("Modifier"), call("padding", [dot(int(16), "dp")]))]],
      lambda(
        [],
        call("Text", [Ast.string("Hello")]),
        call("Button", [["onClick", lambda([], call("increment"))]], lambda([], call("Text", [Ast.string("Add one")])))
      )
    )
    expect([print(sum, 40), print(chain, 40), print(nested, 60)]).toMatchSnapshot()
  })

  it("prints when and try", ({ expect }) => {
    const whenNode = new Ast.WhenExpression({
      subject: x,
      entries: [
        new Ast.WhenEntry({
          conditions: [
            new Ast.WhenConditionWithExpression({ expression: int(0) }),
            new Ast.WhenConditionWithExpression({ expression: int(1) })
          ],
          body: Ast.string("small")
        }),
        new Ast.WhenEntry({
          conditions: [new Ast.WhenConditionInRange({ isNegated: false, expression: binary(int(2), "..", int(9)) })],
          body: block(call("println", [x]), Ast.string("digit"))
        }),
        new Ast.WhenEntry({
          conditions: [new Ast.WhenConditionIsPattern({ isNegated: true, type: type("Int") })],
          body: new Ast.ThrowExpression({ expression: call("IllegalArgumentException") })
        })
      ],
      else: Ast.string("large")
    })
    const tryNode = new Ast.TryExpression({
      block: block(call("parse", [x])),
      catches: [
        new Ast.CatchClause({ name: id("e"), type: type("NumberFormatException"), block: block(Literal.nullConstant) })
      ],
      finally: block(call("close"))
    })
    expect([print(whenNode), print(new Ast.WhenExpression({ entries: [] })), print(tryNode)]).toMatchSnapshot()
  })

  it("refuses a try with neither catch nor finally, and a qualified call of a non-name", ({ expect }) => {
    expect(() => new Ast.TryExpression({ block: block(), catches: [] })).toThrow("Schema validation failed")
    expect(() => dot(a, call(binary(b, "+", c)))).toThrow("Schema validation failed")
  })
})

const statements: ReadonlyArray<readonly [Ast.Statement, string]> = [
  [val("total", binary(a, "+", b)), "val total = a + b"],
  [new Ast.Property({ isVar: true, name: id("count"), type: type("Int") }), "var count: Int"],
  [new Ast.Assignment({ target: dot(x, "y"), operator: "+=", value: int(1) }), "x.y += 1"],
  [
    new Ast.ForStatement({ variables: [id("item")], range: name("items"), body: call("println", [name("item")]) }),
    "for (item in items) println(item)"
  ],
  [
    new Ast.ForStatement({
      label: id("outer"),
      variables: [id("key"), "_"],
      range: name("map"),
      body: block(new Ast.BreakExpression({ label: id("outer") }))
    }),
    "outer@ for ((key, _) in map) {\n  break@outer\n}"
  ],
  [new Ast.WhileStatement({ condition: binary(x, ">", int(0)), body: block() }), "while (x > 0) {}"],
  [
    new Ast.DoWhileStatement({
      body: block(postfix("--", x), new Ast.ContinueExpression({})),
      condition: binary(x, ">", int(0))
    }),
    "do {\n  x--\n  continue\n} while (x > 0)"
  ],
  [ifElse(a, block(call("f")), block(call("g"))), "if (a) {\n  f()\n} else {\n  g()\n}"],
  [ifElse(a, call("f")), "if (a) f()"],
  // A statement that starts with a lambda would attach to the line before.
  [call(lambda([], x)), "({ x }())"],
  [dot(lambda([], x), call("invoke")), "({ x }.invoke())"]
]

describe("statements", () => {
  it("prints each statement", ({ expect }) => {
    expect(Arr.map(statements, ([node]) => printStatement(node))).toEqual(Arr.map(statements, ([, printed]) => printed))
  })

  it("breaks a single-statement body onto its own line when it doesn't fit", ({ expect }) => {
    const longCall = call("println", [Ast.string("a message long enough to wrap")])
    expect([
      printStatement(ifElse(a, longCall, longCall), 40),
      printStatement(new Ast.WhileStatement({ condition: a, body: longCall }), 40)
    ]).toMatchSnapshot()
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "parses every expression and statement the printer writes",
    (ctx) => {
      const lines = [
        ...Arr.map(expressions, ([node], i) => `val e${i} = ${print(node)}`),
        ...Arr.map(pairs, (node, i) => `val p${i} = ${print(node)}`),
        ...Arr.map(templates, ([node], i) => `val t${i} = ${print(node)}`),
        ...Arr.map(statements, ([node]) => printStatement(node))
      ]
      const source = `fun f() {\n${lines.join("\n")}\n}\n`
      return KotlinSyntax.check(ctx, { "expressions.kt": source })
    },
    KotlinSyntax.timeout
  )
})
