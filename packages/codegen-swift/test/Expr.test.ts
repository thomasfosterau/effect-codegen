import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Arr from "effect/Array"
import { id, named, printExpr, ref } from "./utils/build.ts"
import { expectOutput, expectParses } from "./utils/swiftc.ts"

const a = ref("a")
const b = ref("b")
const c = ref("c")

// One operator from each precedence group, loosest first.
const groups: ReadonlyArray<Ast.InfixOperator> = ["=", "||", "&&", "==", "??", "...", "+", "*", "<<"]

const pairs = Arr.flatMap(groups, (outer) => Arr.map(groups, (inner) => [outer, inner] as const))

// `(a inner b) outer c` and `a outer (b inner c)` for every pair of groups.
const pairCases = Arr.flatMap(pairs, ([outer, inner]) => [
  Ast.infix(Ast.infix(a, inner, b), outer, c),
  Ast.infix(a, outer, Ast.infix(b, inner, c))
])

const neg = (e: Ast.Expr) => new Ast.PrefixOperatorExpr({ operator: "-", expression: e })
const not = (e: Ast.Expr) => new Ast.PrefixOperatorExpr({ operator: "!", expression: e })
const tryE = (e: Ast.Expr) => new Ast.TryExpr({ expression: e })
const awaitE = (e: Ast.Expr) => new Ast.AwaitExpr({ expression: e })
const ternary = (condition: Ast.Expr, thenExpression: Ast.Expr, elseExpression: Ast.Expr) =>
  new Ast.TernaryExpr({ condition, thenExpression, elseExpression })
const call = Ast.call
const member = Ast.member

const misc: ReadonlyArray<Ast.Expr> = [
  neg(neg(a)),
  neg(Ast.integer(-1n)),
  neg(Ast.infix(a, "+", b)),
  neg(member(a, id("count"))),
  member(Ast.integer(-1n), id("magnitude")),
  member(Ast.infix(a, "+", b), id("description")),
  member(Ast.integer(1n), id("description")),
  not(call(member(a, id("isEmpty")))),
  new Ast.ForceUnwrapExpr({ expression: neg(a) }),
  member(new Ast.OptionalChainingExpr({ expression: a }), id("count")),
  ternary(a, b, ternary(c, a, b)),
  ternary(ternary(a, b, c), a, b),
  ternary(a, Ast.infix(b, "=", c), a),
  Ast.infix(a, "=", ternary(b, c, a)),
  Ast.infix(a, "=", tryE(call(b))),
  Ast.infix(a, "+", tryE(call(b))),
  Ast.infix(tryE(call(a)), "+", b),
  awaitE(tryE(call(a))),
  tryE(awaitE(call(a))),
  new Ast.TryExpr({ questionOrExclamationMark: "?", expression: call(a) }),
  member(awaitE(call(a)), id("count")),
  new Ast.AsExpr({ expression: Ast.infix(a, "+", b), type: named("Int") }),
  new Ast.AsExpr({ expression: a, questionOrExclamationMark: "?", type: named("String") }),
  Ast.infix(new Ast.AsExpr({ expression: a, questionOrExclamationMark: "!", type: named("Int") }), "+", b),
  new Ast.IsExpr({ expression: a, type: named("Int") }),
  Ast.infix(new Ast.IsExpr({ expression: a, type: named("Int") }), "&&", b),
  Ast.infix(a, "-", Ast.integer(-1n)),
  Ast.infix(a, "<", Ast.infix(b, "<", c))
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
    [id("in"), a],
    [id("default"), b]
  ]),
  new Ast.SubscriptCallExpr({ calledExpression: a, arguments: [new Ast.LabeledExpr({ expression: Ast.integer(0n) })] }),
  call(member(a, id("map")), [], closureWith([Ast.stmt(Ast.infix(Ast.reference("$0"), "*", Ast.integer(2n)))])),
  call(
    member(a, id("reduce")),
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
  new Ast.ArrayExpr({ elements: [a, b, c] }),
  new Ast.ArrayExpr({ elements: [] }),
  new Ast.DictionaryExpr({ elements: [new Ast.DictionaryElement({ key: Ast.string(["a"]), value: Ast.integer(1n) })] }),
  new Ast.DictionaryExpr({ elements: [] }),
  new Ast.TupleExpr({
    elements: [new Ast.LabeledExpr({ expression: a }), new Ast.LabeledExpr({ label: id("y"), expression: b })]
  }),
  new Ast.TupleExpr({ elements: [] }),
  Ast.infix(new Ast.DiscardAssignmentExpr({}), "=", call(a)),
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
    expect(Arr.map(pairCases, (e) => printExpr(e))).toMatchSnapshot()
  })

  it("parenthesises prefix, postfix, try, await, casts and ternaries", ({ expect }) => {
    expect(Arr.map(misc, (e) => printExpr(e))).toMatchSnapshot()
  })

  it("prints calls, closures, collections and key paths", ({ expect }) => {
    expect(Arr.map(postfixAndLiterals, (e) => printExpr(e))).toMatchSnapshot()
  })

  it("breaks long calls, modifier chains and operators across lines", ({ expect }) => {
    expect(printExpr(swiftUI)).toMatchSnapshot()
    const longSum = Arr.reduce(
      Arr.map(["first", "second", "third", "fourth", "fifth", "sixth", "seventh"], (n) => ref(`${n}Value`)),
      Ast.integer(0n),
      (acc: Ast.Expr, e): Ast.Expr => Ast.infix(acc, "+", e)
    )
    expect(printExpr(longSum, 60)).toMatchSnapshot()
  })
})

// A small linear congruential generator, so the random trees are the same on every run.
const random = (seed: number) => {
  let state = seed
  return (n: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state % n
  }
}

const int64 = (n: bigint) => BigInt.asIntN(64, n)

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
  ["&+", (x, y) => int64(x + y)],
  ["&-", (x, y) => int64(x - y)],
  ["&*", (x, y) => int64(x * y)],
  ["&", (x, y) => x & y],
  ["|", (x, y) => x | y],
  ["^", (x, y) => x ^ y]
]
const intTree = (next: (n: number) => number, depth: number): readonly [Ast.Expr, bigint] => {
  const choice = next(depth === 0 ? 1 : 10)
  if (choice === 0) {
    const [name, value] = intVars[next(intVars.length)] ?? ["a", 3n]
    return [ref(name), value]
  }
  if (choice === 1) {
    const [e, v] = intTree(next, depth - 1)
    return [new Ast.PrefixOperatorExpr({ operator: "~", expression: e }), ~v]
  }
  if (choice === 2) {
    const [e, v] = intTree(next, depth - 1)
    const amount = next(5)
    return [Ast.infix(e, "<<", Ast.integer(BigInt(amount))), int64(v << BigInt(amount))]
  }
  const [op, f] = intOps[next(intOps.length)] ?? intOps[0]
  const [l, lv] = intTree(next, depth - 1)
  const [r, rv] = intTree(next, depth - 1)
  return [Ast.infix(l, op, r), f(lv, rv)]
}

// Random Bool expressions over comparisons of Int trees, `!`, `&&`, `||`,
// `==` and the ternary operator.
const boolTree = (next: (n: number) => number, depth: number): readonly [Ast.Expr, boolean] => {
  const choice = next(depth === 0 ? 1 : 6)
  if (choice === 0) {
    const [l, lv] = intTree(next, 1)
    const [r, rv] = intTree(next, 1)
    return [Ast.infix(l, "<", r), lv < rv]
  }
  if (choice === 1) {
    const [e, v] = boolTree(next, depth - 1)
    return [not(e), !v]
  }
  if (choice === 2) {
    const [cnd, cv] = boolTree(next, depth - 1)
    const [t, tv] = boolTree(next, depth - 1)
    const [f, fv] = boolTree(next, depth - 1)
    return [ternary(cnd, t, f), cv ? tv : fv]
  }
  const [op, fn] = (
    [
      ["&&", (x: boolean, y: boolean) => x && y],
      ["||", (x: boolean, y: boolean) => x || y],
      ["==", (x: boolean, y: boolean) => x === y]
    ] as const
  )[choice - 3] ?? ["&&", (x: boolean, y: boolean) => x && y]
  const [l, lv] = boolTree(next, depth - 1)
  const [r, rv] = boolTree(next, depth - 1)
  return [Ast.infix(l, op, r), fn(lv, rv)]
}

const next = random(20261204)
const intCases = Arr.makeBy(60, () => intTree(next, 4))
const boolCases = Arr.makeBy(60, () => boolTree(next, 3))

const program = [
  ...Arr.map(intVars, ([name, value]) => `let ${name}: Int = ${value}`),
  ...Arr.map(intCases, ([e], i) => `let i${i}: Int = ${printExpr(e, 1000)}`),
  ...Arr.map(boolCases, ([e], i) => `let b${i}: Bool = ${printExpr(e, 1000)}`),
  `print(${Arr.map(intCases, (_, i) => `i${i}`).join(", ")}, separator: "\\n")`,
  `print(${Arr.map(boolCases, (_, i) => `b${i}`).join(", ")}, separator: "\\n")`
].join("\n")

const expected = [...Arr.map(intCases, ([, v]) => `${v}`), ...Arr.map(boolCases, ([, v]) => `${v}`)]
  .map((line) => `${line}\n`)
  .join("")

layer(NodeServices.layer)("Swift expressions under swiftc", (swiftc) => {
  swiftc.effect("parses every precedence pair and parenthesisation case", () =>
    expectParses(Arr.map([...pairCases, ...misc], (e, i) => `let x${i} = ${printExpr(e)}`).join("\n"))
  )

  swiftc.effect("parses calls, closures, collections, key paths and broken chains", () =>
    expectParses(
      [
        ...Arr.map(postfixAndLiterals, (e, i) => `let y${i} = ${printExpr(e)}`),
        `let view = ${printExpr(swiftUI)}`,
        `let narrow = ${printExpr(swiftUI, 30)}`
      ].join("\n")
    )
  )

  swiftc.effect("evaluates random operator trees to the values their shape means", () =>
    expectOutput(program, expected)
  )
})
