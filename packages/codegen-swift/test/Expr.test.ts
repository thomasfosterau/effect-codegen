import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Array from "effect/Array"
import { id, named, printExpr, ref } from "./utils/build.ts"
import { expectOutput, expectParses } from "./utils/swiftc.ts"

const firstDeclReferenceExpr = ref("a")
const secondDeclReferenceExpr = ref("b")
const thirdDeclReferenceExpr = ref("c")

// One operator from each precedence group, loosest first.
const groups: ReadonlyArray<Ast.InfixOperator> = ["=", "||", "&&", "==", "??", "...", "+", "*", "<<"]

const pairs = Array.flatMap(groups, (outer) => Array.map(groups, (inner) => [outer, inner] as const))

// `(a inner b) outer c` and `a outer (b inner c)` for every pair of groups.
const pairCases = Array.flatMap(pairs, ([outer, inner]) => [
  Ast.infix(Ast.infix(firstDeclReferenceExpr, inner, secondDeclReferenceExpr), outer, thirdDeclReferenceExpr),
  Ast.infix(firstDeclReferenceExpr, outer, Ast.infix(secondDeclReferenceExpr, inner, thirdDeclReferenceExpr))
])

const neg = (expr: Ast.Expr) => new Ast.PrefixOperatorExpr({ operator: "-", expression: expr })
const not = (expr: Ast.Expr) => new Ast.PrefixOperatorExpr({ operator: "!", expression: expr })
const tryE = (expr: Ast.Expr) => new Ast.TryExpr({ expression: expr })
const awaitE = (expr: Ast.Expr) => new Ast.AwaitExpr({ expression: expr })
const ternary = (condition: Ast.Expr, thenExpression: Ast.Expr, elseExpression: Ast.Expr) =>
  new Ast.TernaryExpr({ condition, thenExpression, elseExpression })
const call = Ast.call
const member = Ast.member

const misc: ReadonlyArray<Ast.Expr> = [
  neg(neg(firstDeclReferenceExpr)),
  neg(Ast.integer(-1n)),
  neg(Ast.infix(firstDeclReferenceExpr, "+", secondDeclReferenceExpr)),
  neg(member(firstDeclReferenceExpr, id("count"))),
  member(Ast.integer(-1n), id("magnitude")),
  member(Ast.infix(firstDeclReferenceExpr, "+", secondDeclReferenceExpr), id("description")),
  member(Ast.integer(1n), id("description")),
  not(call(member(firstDeclReferenceExpr, id("isEmpty")))),
  new Ast.ForceUnwrapExpr({ expression: neg(firstDeclReferenceExpr) }),
  member(new Ast.OptionalChainingExpr({ expression: firstDeclReferenceExpr }), id("count")),
  ternary(
    firstDeclReferenceExpr,
    secondDeclReferenceExpr,
    ternary(thirdDeclReferenceExpr, firstDeclReferenceExpr, secondDeclReferenceExpr)
  ),
  ternary(
    ternary(firstDeclReferenceExpr, secondDeclReferenceExpr, thirdDeclReferenceExpr),
    firstDeclReferenceExpr,
    secondDeclReferenceExpr
  ),
  ternary(
    firstDeclReferenceExpr,
    Ast.infix(secondDeclReferenceExpr, "=", thirdDeclReferenceExpr),
    firstDeclReferenceExpr
  ),
  Ast.infix(
    firstDeclReferenceExpr,
    "=",
    ternary(secondDeclReferenceExpr, thirdDeclReferenceExpr, firstDeclReferenceExpr)
  ),
  Ast.infix(firstDeclReferenceExpr, "=", tryE(call(secondDeclReferenceExpr))),
  Ast.infix(firstDeclReferenceExpr, "+", tryE(call(secondDeclReferenceExpr))),
  Ast.infix(tryE(call(firstDeclReferenceExpr)), "+", secondDeclReferenceExpr),
  awaitE(tryE(call(firstDeclReferenceExpr))),
  tryE(awaitE(call(firstDeclReferenceExpr))),
  new Ast.TryExpr({ questionOrExclamationMark: "?", expression: call(firstDeclReferenceExpr) }),
  member(awaitE(call(firstDeclReferenceExpr)), id("count")),
  new Ast.AsExpr({ expression: Ast.infix(firstDeclReferenceExpr, "+", secondDeclReferenceExpr), type: named("Int") }),
  new Ast.AsExpr({ expression: firstDeclReferenceExpr, questionOrExclamationMark: "?", type: named("String") }),
  Ast.infix(
    new Ast.AsExpr({ expression: firstDeclReferenceExpr, questionOrExclamationMark: "!", type: named("Int") }),
    "+",
    secondDeclReferenceExpr
  ),
  new Ast.IsExpr({ expression: firstDeclReferenceExpr, type: named("Int") }),
  Ast.infix(new Ast.IsExpr({ expression: firstDeclReferenceExpr, type: named("Int") }), "&&", secondDeclReferenceExpr),
  Ast.infix(firstDeclReferenceExpr, "-", Ast.integer(-1n)),
  Ast.infix(firstDeclReferenceExpr, "<", Ast.infix(secondDeclReferenceExpr, "<", thirdDeclReferenceExpr))
]

const closureWith = (statements: ReadonlyArray<Ast.Stmt>, signature?: Ast.ClosureSignature) =>
  signature === undefined ? new Ast.ClosureExpr({ statements }) : new Ast.ClosureExpr({ signature, statements })

const postfixAndLiterals: ReadonlyArray<Ast.Expr> = [
  Ast.implicitMember(id("red")),
  call(Ast.implicitMember("init"), [Ast.integer(1n)]),
  member(Ast.reference("self"), id("value")),
  member(Ast.reference("Self"), "init"),
  member(ref("Int"), "self"),
  call(ref("print"), [Ast.string(["hi"]), [id("terminator"), Ast.string([""])]]),
  call(ref("f"), [
    [id("in"), firstDeclReferenceExpr],
    [id("default"), secondDeclReferenceExpr]
  ]),
  new Ast.SubscriptCallExpr({
    calledExpression: firstDeclReferenceExpr,
    arguments: [new Ast.LabeledExpr({ expression: Ast.integer(0n) })]
  }),
  call(
    member(firstDeclReferenceExpr, id("map")),
    [],
    closureWith([Ast.stmt(Ast.infix(Ast.reference("$0"), "*", Ast.integer(2n)))])
  ),
  call(
    member(firstDeclReferenceExpr, id("reduce")),
    [Ast.integer(0n)],
    closureWith([Ast.stmt(Ast.infix(Ast.reference("$0"), "+", Ast.reference("$1")))])
  ),
  new Ast.FunctionCallExpr({
    calledExpression: ref("sheet"),
    arguments: [],
    trailingClosure: closureWith([Ast.stmt(call(ref("content")))]),
    additionalTrailingClosures: [
      new Ast.MultipleTrailingClosureElement({ label: id("onDismiss"), closure: closureWith([]) })
    ]
  }),
  closureWith(
    [Ast.stmt(Ast.infix(ref("x"), "+", Ast.integer(1n)))],
    new Ast.ClosureSignature({ parameters: [new Ast.ClosureParameter({ firstName: id("x") })] })
  ),
  closureWith(
    [new Ast.ReturnStmt({ expression: ref("x") })],
    new Ast.ClosureSignature({
      capture: [new Ast.ClosureCapture({ specifier: "weak", name: "self" })],
      parameters: [new Ast.ClosureParameter({ firstName: "_", secondName: id("x"), type: named("Int") })],
      effectSpecifiers: new Ast.EffectSpecifiers({ async: true, throws: true }),
      returnType: named("Int")
    })
  ),
  closureWith([]),
  new Ast.ArrayExpr({ elements: [firstDeclReferenceExpr, secondDeclReferenceExpr, thirdDeclReferenceExpr] }),
  new Ast.ArrayExpr({ elements: [] }),
  new Ast.DictionaryExpr({ elements: [new Ast.DictionaryElement({ key: Ast.string(["a"]), value: Ast.integer(1n) })] }),
  new Ast.DictionaryExpr({ elements: [] }),
  new Ast.TupleExpr({
    elements: [
      new Ast.LabeledExpr({ expression: firstDeclReferenceExpr }),
      new Ast.LabeledExpr({ label: id("y"), expression: secondDeclReferenceExpr })
    ]
  }),
  new Ast.TupleExpr({ elements: [] }),
  Ast.infix(new Ast.DiscardAssignmentExpr({}), "=", call(firstDeclReferenceExpr)),
  new Ast.KeyPathExpr({
    components: [
      new Ast.KeyPathPropertyComponent({ declName: id("user") }),
      new Ast.KeyPathOptionalComponent({ questionOrExclamationMark: "?" }),
      new Ast.KeyPathPropertyComponent({ declName: id("name") })
    ]
  }),
  new Ast.KeyPathExpr({
    root: named("Array", named("Int")),
    components: [new Ast.KeyPathPropertyComponent({ declName: id("count") })]
  })
]

// A SwiftUI-style modifier chain that is too long for one line.
const swiftUI = call(
  ref("VStack"),
  [[id("spacing"), Ast.integer(8n)]],
  closureWith([
    Ast.stmt(
      call(
        member(
          call(member(call(ref("Text"), [Ast.string(["Hello, world"])]), id("font")), [
            Ast.implicitMember(id("largeTitle"))
          ]),
          id("padding")
        ),
        [Ast.implicitMember(id("horizontal")), Ast.integer(16n)]
      )
    ),
    Ast.stmt(
      call(
        ref("Button"),
        [Ast.string(["Increment"])],
        closureWith([Ast.stmt(Ast.infix(ref("count"), "+=", Ast.integer(1n)))])
      )
    )
  ])
)

describe("Swift expressions", () => {
  it("parenthesises every pair of precedence groups only where grouping needs it", ({ expect }) => {
    expect(Array.map(pairCases, (pairCase) => printExpr(pairCase))).toMatchSnapshot()
  })

  it("parenthesises prefix, postfix, try, await, casts and ternaries", ({ expect }) => {
    expect(Array.map(misc, (expr) => printExpr(expr))).toMatchSnapshot()
  })

  it("prints calls, closures, collections and key paths", ({ expect }) => {
    expect(Array.map(postfixAndLiterals, (postfixAndLiteral) => printExpr(postfixAndLiteral))).toMatchSnapshot()
  })

  it("breaks long calls, modifier chains and operators across lines", ({ expect }) => {
    expect(printExpr(swiftUI)).toMatchSnapshot()
    const longSum = Array.reduce(
      Array.map(["first", "second", "third", "fourth", "fifth", "sixth", "seventh"], (name) => ref(`${name}Value`)),
      Ast.integer(0n),
      (acc: Ast.Expr, declReferenceExpr): Ast.Expr => Ast.infix(acc, "+", declReferenceExpr)
    )
    expect(printExpr(longSum, 60)).toMatchSnapshot()
  })
})

// A small linear congruential generator, so the random trees are the same on every run.
const random = (seed: number) => {
  let state = seed
  return (count: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state % count
  }
}

const int64 = (count: bigint) => BigInt.asIntN(64, count)

// Random Int expressions over `a`…`e`, with the value JavaScript computes for
// the tree's own grouping. Wrapping operators keep Swift from trapping.
const intVars: ReadonlyArray<readonly [string, bigint]> = [
  ["a", 3n],
  ["b", -7n],
  ["c", 12n],
  ["d", 5n],
  ["e", -2n]
]
const intOps: ReadonlyArray<readonly [Ast.InfixOperator, (x: bigint, y: bigint) => bigint]> = [
  ["&+", (left, right) => int64(left + right)],
  ["&-", (left, right) => int64(left - right)],
  ["&*", (left, right) => int64(left * right)],
  ["&", (left, right) => left & right],
  ["|", (left, right) => left | right],
  ["^", (left, right) => left ^ right]
]
const intTree = (next: (n: number) => number, depth: number): readonly [Ast.Expr, bigint] => {
  const choice = next(depth === 0 ? 1 : 10)
  if (choice === 0) {
    const [name, value] = intVars[next(intVars.length)] ?? ["a", 3n]
    return [ref(name), value]
  }
  if (choice === 1) {
    const [expr, value] = intTree(next, depth - 1)
    return [new Ast.PrefixOperatorExpr({ operator: "~", expression: expr }), ~value]
  }
  if (choice === 2) {
    const [expr, value] = intTree(next, depth - 1)
    const amount = next(5)
    return [Ast.infix(expr, "<<", Ast.integer(BigInt(amount))), int64(value << BigInt(amount))]
  }
  const [op, transform] = intOps[next(intOps.length)] ?? intOps[0]
  const [firstExpr, lv] = intTree(next, depth - 1)
  const [secondExpr, rv] = intTree(next, depth - 1)
  return [Ast.infix(firstExpr, op, secondExpr), transform(lv, rv)]
}

// Random Bool expressions over comparisons of Int trees, `!`, `&&`, `||`,
// `==` and the ternary operator.
const boolTree = (next: (n: number) => number, depth: number): readonly [Ast.Expr, boolean] => {
  const choice = next(depth === 0 ? 1 : 6)
  if (choice === 0) {
    const [expr, lv] = intTree(next, 1)
    const [result, rv] = intTree(next, 1)
    return [Ast.infix(expr, "<", result), lv < rv]
  }
  if (choice === 1) {
    const [expr, value] = boolTree(next, depth - 1)
    return [not(expr), !value]
  }
  if (choice === 2) {
    const [cnd, cv] = boolTree(next, depth - 1)
    const [expr, tv] = boolTree(next, depth - 1)
    const [field, fv] = boolTree(next, depth - 1)
    return [ternary(cnd, expr, field), cv ? tv : fv]
  }
  const [op, fn] = (
    [
      ["&&", (left: boolean, right: boolean) => left && right],
      ["||", (left: boolean, right: boolean) => left || right],
      ["==", (left: boolean, right: boolean) => left === right]
    ] as const
  )[choice - 3] ?? ["&&", (left: boolean, right: boolean) => left && right]
  const [firstExpr, lv] = boolTree(next, depth - 1)
  const [secondExpr, rv] = boolTree(next, depth - 1)
  return [Ast.infix(firstExpr, op, secondExpr), fn(lv, rv)]
}

const next = random(20261204)
const intCases = Array.makeBy(60, () => intTree(next, 4))
const boolCases = Array.makeBy(60, () => boolTree(next, 3))

const program = [
  ...Array.map(intVars, ([name, value]) => `let ${name}: Int = ${value}`),
  ...Array.map(intCases, ([expr], index) => `let i${index}: Int = ${printExpr(expr, 1000)}`),
  ...Array.map(boolCases, ([expr], index) => `let b${index}: Bool = ${printExpr(expr, 1000)}`),
  `print(${Array.map(intCases, (_, index) => `i${index}`).join(", ")}, separator: "\\n")`,
  `print(${Array.map(boolCases, (_, index) => `b${index}`).join(", ")}, separator: "\\n")`
].join("\n")

const expected = [...Array.map(intCases, ([, value]) => `${value}`), ...Array.map(boolCases, ([, value]) => `${value}`)]
  .map((line) => `${line}\n`)
  .join("")

layer(NodeServices.layer)("Swift expressions under swiftc", (swiftc) => {
  swiftc.effect("parses every precedence pair and parenthesisation case", () =>
    expectParses(Array.map([...pairCases, ...misc], (expr, index) => `let x${index} = ${printExpr(expr)}`).join("\n"))
  )

  swiftc.effect("parses calls, closures, collections, key paths and broken chains", () =>
    expectParses(
      [
        ...Array.map(
          postfixAndLiterals,
          (postfixAndLiteral, index) => `let y${index} = ${printExpr(postfixAndLiteral)}`
        ),
        `let view = ${printExpr(swiftUI)}`,
        `let narrow = ${printExpr(swiftUI, 30)}`
      ].join("\n")
    )
  )

  swiftc.effect("evaluates random operator trees to the values their shape means", () =>
    expectOutput(program, expected)
  )
})
