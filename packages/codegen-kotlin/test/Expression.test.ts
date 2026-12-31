import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-kotlin/Literal"
import * as Printer from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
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

const [firstNameReference, secondNameReference, thirdNameReference, fourthNameReference] = [
  name("a"),
  name("b"),
  name("c"),
  name("x")
]

// One operator from each precedence level, tightest first.
const levels = ["*", "+", "..", "shl", "?:", "in", "<", "==", "&&", "||"]

// Each pair of levels, nested both ways: `(a inner b) outer c` and
// `a outer (b inner c)`, parenthesised only where Kotlin needs it.
const pairs = Array.flatMap(levels, (outer) =>
  Array.flatMap(levels, (inner) => [
    binary(binary(firstNameReference, inner, secondNameReference), outer, thirdNameReference),
    binary(firstNameReference, outer, binary(secondNameReference, inner, thirdNameReference))
  ])
)

const expressions: ReadonlyArray<readonly [Ast.Expression, string]> = [
  // Associativity
  [binary(binary(firstNameReference, "-", secondNameReference), "-", thirdNameReference), "a - b - c"],
  [binary(firstNameReference, "-", binary(secondNameReference, "-", thirdNameReference)), "a - (b - c)"],
  [binary(binary(firstNameReference, "<", secondNameReference), "<", thirdNameReference), "(a < b) < c"],
  [binary(firstNameReference, "<", binary(secondNameReference, "<", thirdNameReference)), "a < (b < c)"],
  [binary(binary(firstNameReference, "..", secondNameReference), "..", thirdNameReference), "a..b..c"],
  [binary(firstNameReference, "..<", binary(secondNameReference, "+", thirdNameReference)), "a..<b + c"],
  // Prefix and postfix
  [prefix("-", prefix("-", fourthNameReference)), "-(-x)"],
  [prefix("!", prefix("!", fourthNameReference)), "!(!x)"],
  [prefix("-", int(-1)), "-(-1)"],
  [prefix("-", binary(firstNameReference, "+", secondNameReference)), "-(a + b)"],
  [prefix("!", postfix("!!", fourthNameReference)), "!x!!"],
  [postfix("!!", prefix("-", fourthNameReference)), "(-x)!!"],
  [postfix("++", dot(fourthNameReference, "count")), "x.count++"],
  [binary(firstNameReference, "-", int(-1)), "a - -1"],
  [dot(int(-1), call("toString")), "(-1).toString()"],
  [dot(prefix("-", fourthNameReference), "absoluteValue"), "(-x).absoluteValue"],
  [dot(binary(firstNameReference, "+", secondNameReference), call("plus", [thirdNameReference])), "(a + b).plus(c)"],
  [
    new Ast.ArrayAccessExpression({
      array: binary(firstNameReference, "?:", secondNameReference),
      indices: [int(0), fourthNameReference]
    }),
    "(a ?: b)[0, x]"
  ],
  // Type checks and casts
  [
    new Ast.AsExpression({
      left: binary(firstNameReference, "+", secondNameReference),
      isSafe: false,
      type: type("Int")
    }),
    "(a + b) as Int"
  ],
  [
    new Ast.AsExpression({ left: prefix("-", fourthNameReference), isSafe: true, type: nullable(type("Int")) }),
    "-x as? Int?"
  ],
  [
    binary(
      new Ast.AsExpression({ left: firstNameReference, isSafe: false, type: type("Int") }),
      "*",
      secondNameReference
    ),
    "a as Int * b"
  ],
  [
    binary(
      new Ast.AsExpression({ left: firstNameReference, isSafe: false, type: type("Int") }),
      "<",
      secondNameReference
    ),
    "(a as Int) < b"
  ],
  [
    binary(
      new Ast.IsExpression({ left: firstNameReference, isNegated: true, type: type("String") }),
      "&&",
      secondNameReference
    ),
    "a !is String && b"
  ],
  [
    new Ast.IsExpression({
      left: binary(firstNameReference, "?:", secondNameReference),
      isNegated: false,
      type: type("String")
    }),
    "a ?: b is String"
  ],
  [
    binary(
      new Ast.IsExpression({ left: firstNameReference, isNegated: false, type: type("String") }),
      "?:",
      secondNameReference
    ),
    "(a is String) ?: b"
  ],
  // Expressions that run on to the right
  [binary(ifElse(firstNameReference, secondNameReference, thirdNameReference), "+", int(1)), "(if (a) b else c) + 1"],
  [binary(int(1), "+", ifElse(firstNameReference, secondNameReference, thirdNameReference)), "1 + if (a) b else c"],
  [binary(firstNameReference, "?:", returns()), "a ?: return"],
  [binary(binary(firstNameReference, "?:", returns()), "?:", secondNameReference), "a ?: (return) ?: b"],
  [
    binary(firstNameReference, "?:", new Ast.ThrowExpression({ expression: call("IllegalStateException") })),
    "a ?: throw IllegalStateException()"
  ],
  [
    ifElse(firstNameReference, ifElse(secondNameReference, thirdNameReference), fourthNameReference),
    "if (a) (if (b) c) else x"
  ],
  [
    ifElse(firstNameReference, ifElse(secondNameReference, thirdNameReference, fourthNameReference), int(1)),
    "if (a) if (b) c else x else 1"
  ],
  [
    ifElse(firstNameReference, secondNameReference, ifElse(thirdNameReference, fourthNameReference, int(1))),
    "if (a) b else if (c) x else 1"
  ],
  [
    ifElse(firstNameReference, returns(binary(secondNameReference, "+", thirdNameReference)), fourthNameReference),
    "if (a) return b + c else x"
  ],
  [dot(ifElse(firstNameReference, secondNameReference, thirdNameReference), "size"), "(if (a) b else c).size"],
  // Calls and lambdas
  [call("f"), "f()"],
  [call("f", [firstNameReference, ["name", secondNameReference]]), "f(a, name = b)"],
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
      arguments: [new Ast.ValueArgument({ isSpread: true, expression: fourthNameReference })]
    }),
    "listOf<Int>(*x)"
  ],
  [call(lambda([], fourthNameReference)), "{ x }()"],
  [call(binary(firstNameReference, "?:", secondNameReference)), "(a ?: b)()"],
  [dot(firstNameReference, call("let", [], lambda(["it"], fourthNameReference)), "?."), "a?.let { it -> x }"],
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
    entries: Array.map(entries, (entry) =>
      Predicate.isString(entry)
        ? new CoreLiteral.StringLiteral({ value: entry })
        : Predicate.isTagged(entry, "NameReference")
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
  [template(false, "sum: ", binary(firstNameReference, "+", secondNameReference)), '"sum: ${a + b}"'],
  [template(false, "$", name("x"), '"'), '"\\$$x\\""'],
  [template(true, name("x"), '"', '""', ""), '"""$x""${\'"\'}"""'],
  [template(true, 'a"', name("x")), '"""a"$x"""'],
  [template(true, "line\n", name("x"), "$y"), '"""line\n$x${\'$\'}y"""']
]

describe("expressions", () => {
  it("prints each expression with the parentheses it needs", ({ expect }) => {
    expect(Array.map(expressions, ([node]) => print(node))).toEqual(Array.map(expressions, ([, printed]) => printed))
  })

  it("parenthesises each pair of operator levels", ({ expect }) => {
    expect(Array.map(pairs, (node) => print(node))).toMatchSnapshot()
  })

  it("prints string templates", ({ expect }) => {
    expect(Array.map(templates, ([node]) => print(node))).toEqual(Array.map(templates, ([, printed]) => printed))
  })

  it("breaks long expressions after operators and before calls in a chain", ({ expect }) => {
    const sum = Array.reduce(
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
      subject: fourthNameReference,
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
          body: block(call("println", [fourthNameReference]), Ast.string("digit"))
        }),
        new Ast.WhenEntry({
          conditions: [new Ast.WhenConditionIsPattern({ isNegated: true, type: type("Int") })],
          body: new Ast.ThrowExpression({ expression: call("IllegalArgumentException") })
        })
      ],
      else: Ast.string("large")
    })
    const tryNode = new Ast.TryExpression({
      block: block(call("parse", [fourthNameReference])),
      catches: [
        new Ast.CatchClause({ name: id("e"), type: type("NumberFormatException"), block: block(Literal.nullConstant) })
      ],
      finally: block(call("close"))
    })
    expect([print(whenNode), print(new Ast.WhenExpression({ entries: [] })), print(tryNode)]).toMatchSnapshot()
  })

  it("refuses a try with neither catch nor finally, and a qualified call of a non-name", ({ expect }) => {
    expect(() => new Ast.TryExpression({ block: block(), catches: [] })).toThrow("Schema validation failed")
    expect(() => dot(firstNameReference, call(binary(secondNameReference, "+", thirdNameReference)))).toThrow(
      "Schema validation failed"
    )
  })
})

const statements: ReadonlyArray<readonly [Ast.Statement, string]> = [
  [val("total", binary(firstNameReference, "+", secondNameReference)), "val total = a + b"],
  [new Ast.Property({ isVar: true, name: id("count"), type: type("Int") }), "var count: Int"],
  [new Ast.Assignment({ target: dot(fourthNameReference, "y"), operator: "+=", value: int(1) }), "x.y += 1"],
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
  [new Ast.WhileStatement({ condition: binary(fourthNameReference, ">", int(0)), body: block() }), "while (x > 0) {}"],
  [
    new Ast.DoWhileStatement({
      body: block(postfix("--", fourthNameReference), new Ast.ContinueExpression({})),
      condition: binary(fourthNameReference, ">", int(0))
    }),
    "do {\n  x--\n  continue\n} while (x > 0)"
  ],
  [ifElse(firstNameReference, block(call("f")), block(call("g"))), "if (a) {\n  f()\n} else {\n  g()\n}"],
  [ifElse(firstNameReference, call("f")), "if (a) f()"],
  // A statement that starts with a lambda would attach to the line before.
  [call(lambda([], fourthNameReference)), "({ x }())"],
  [dot(lambda([], fourthNameReference), call("invoke")), "({ x }.invoke())"]
]

describe("statements", () => {
  it("prints each statement", ({ expect }) => {
    expect(Array.map(statements, ([node]) => printStatement(node))).toEqual(
      Array.map(statements, ([, printed]) => printed)
    )
  })

  it("breaks a single-statement body onto its own line when it doesn't fit", ({ expect }) => {
    const longCall = call("println", [Ast.string("a message long enough to wrap")])
    expect([
      printStatement(ifElse(firstNameReference, longCall, longCall), 40),
      printStatement(new Ast.WhileStatement({ condition: firstNameReference, body: longCall }), 40)
    ]).toMatchSnapshot()
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "parses every expression and statement the printer writes",
    (ctx) => {
      const lines = [
        ...Array.map(expressions, ([node], index) => `val e${index} = ${print(node)}`),
        ...Array.map(pairs, (node, index) => `val p${index} = ${print(node)}`),
        ...Array.map(templates, ([node], index) => `val t${index} = ${print(node)}`),
        ...Array.map(statements, ([node]) => printStatement(node))
      ]
      const source = `fun f() {\n${lines.join("\n")}\n}\n`
      return KotlinSyntax.check(ctx, { "expressions.kt": source })
    },
    KotlinSyntax.timeout
  )
})
