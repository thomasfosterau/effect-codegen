// Precedence checked against rustc: every pair of binary operators, nested
// both ways, is printed, compiled and evaluated, and must give the value of
// the tree it was printed from.
import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { ty } from "./support/build.ts"
import { describeRustc, evaluateBytes } from "./support/rustc.ts"

const print = (node: Ast.Expr) => Printer.print(RustPrinter.expr(node), { width: Infinity })

const num = (value: bigint) =>
  new Ast.ExprLit({ lit: new Ast.LitInt({ value: new Literal.IntegerLiteral({ value }), suffix: "i128" }) })
const bin = (left: Ast.Expr, op: Ast.BinOp, right: Ast.Expr) => new Ast.ExprBinary({ left, op, right })

const arithmetic = ["+", "-", "*", "/", "%", "&", "|", "^", "<<", ">>"] as const

const intOps: Record<(typeof arithmetic)[number], (l: bigint, r: bigint) => Option.Option<bigint>> = {
  "+": (left, right) => Option.some(left + right),
  "-": (left, right) => Option.some(left - right),
  "*": (left, right) => Option.some(left * right),
  "/": (left, right) => (right === 0n ? Option.none() : Option.some(left / right)),
  "%": (left, right) => (right === 0n ? Option.none() : Option.some(left % right)),
  "&": (left, right) => Option.some(left & right),
  "|": (left, right) => Option.some(left | right),
  "^": (left, right) => Option.some(left ^ right),
  "<<": (left, right) => (right < 0n || right >= 128n ? Option.none() : Option.some(BigInt.asIntN(128, left << right))),
  ">>": (left, right) => (right < 0n || right >= 128n ? Option.none() : Option.some(left >> right))
}

const isArithmetic = (op: Ast.BinOp): op is (typeof arithmetic)[number] => Array.contains(arithmetic, op)

// Rust's i128 semantics, which BigInt shares for these operators; `None`
// where Rust would panic.
const evaluate = (node: Ast.Expr): Option.Option<bigint> => {
  if (Predicate.isTagged(node, "ExprLit") && Predicate.isTagged(node.lit, "LitInt"))
    return Option.some(node.lit.value.value)
  if (Predicate.isTagged(node, "ExprUnary")) return Option.map(evaluate(node.expr), (value) => -value)
  if (Predicate.isTagged(node, "ExprCast")) return evaluate(node.expr)
  if (Predicate.isTagged(node, "ExprBinary") && isArithmetic(node.op)) {
    const op = intOps[node.op]
    return Option.flatMap(Option.all([evaluate(node.left), evaluate(node.right)]), ([length, result]) =>
      op(length, result)
    )
  }
  return Option.none()
}

const le128 = (value: bigint) =>
  Array.makeBy(16, (index) => Number((BigInt.asUintN(128, value) >> BigInt(index * 8)) & 0xffn))

const [firstExprLit, secondExprLit, thirdExprLit] = [num(7n), num(3n), num(2n)]
const pairs = Array.flatMap(arithmetic, (op1) =>
  Array.flatMap(arithmetic, (op2) => [
    bin(bin(firstExprLit, op1, secondExprLit), op2, thirdExprLit),
    bin(firstExprLit, op1, bin(secondExprLit, op2, thirdExprLit))
  ])
)
const prefixed = [
  new Ast.ExprUnary({ op: "-", expr: bin(firstExprLit, "+", secondExprLit) }),
  bin(new Ast.ExprUnary({ op: "-", expr: firstExprLit }), "*", secondExprLit),
  new Ast.ExprCast({ expr: bin(firstExprLit, "-", secondExprLit), ty: ty("i128") }),
  bin(new Ast.ExprCast({ expr: firstExprLit, ty: ty("i128") }), "<<", thirdExprLit),
  bin(firstExprLit, "-", new Ast.ExprUnary({ op: "-", expr: secondExprLit }))
]
const cases = Array.getSomes(
  Array.map([...pairs, ...prefixed], (node) => Option.map(evaluate(node), (value) => ({ node, value })))
)

const comparisons = ["==", "!=", "<", "<=", ">", ">="] as const
const compare: Record<(typeof comparisons)[number], (l: bigint, r: bigint) => boolean> = {
  "==": (left, right) => left === right,
  "!=": (left, right) => left !== right,
  "<": (left, right) => left < right,
  "<=": (left, right) => left <= right,
  ">": (left, right) => left > right,
  ">=": (left, right) => left >= right
}

// Comparisons of arithmetic, joined by `&&` and `||` nested both ways.
const boolCases = Array.flatMap(comparisons, (cmp) =>
  Array.flatMap(["&&", "||"] as const, (lazy) => {
    const left = bin(bin(firstExprLit, "-", secondExprLit), cmp, thirdExprLit)
    const right = bin(secondExprLit, cmp, bin(firstExprLit, "%", thirdExprLit))
    const firstFlag = compare[cmp](4n, 2n)
    const secondFlag = compare[cmp](3n, 1n)
    const join = (flag: boolean, query: boolean) => (lazy === "&&" ? flag && query : flag || query)
    return [
      {
        node: bin(bin(left, lazy, right), lazy === "&&" ? "||" : "&&", left),
        value: lazy === "&&" ? join(firstFlag, secondFlag) || firstFlag : join(firstFlag, secondFlag) && firstFlag
      },
      {
        node: bin(left, lazy === "&&" ? "||" : "&&", bin(right, lazy, left)),
        value: lazy === "&&" ? firstFlag || join(secondFlag, firstFlag) : firstFlag && join(secondFlag, firstFlag)
      }
    ]
  })
)

describe("operator parenthesisation", () => {
  it("parenthesises only where grouping needs it", () => {
    expect(
      Array.map(
        [
          bin(bin(firstExprLit, "-", secondExprLit), "-", thirdExprLit),
          bin(firstExprLit, "-", bin(secondExprLit, "-", thirdExprLit)),
          bin(bin(firstExprLit, "+", secondExprLit), "*", thirdExprLit),
          bin(firstExprLit, "+", bin(secondExprLit, "*", thirdExprLit)),
          bin(bin(firstExprLit, "==", secondExprLit), "==", thirdExprLit),
          bin(bin(firstExprLit, "<<", secondExprLit), "&", thirdExprLit)
        ],
        print
      )
    ).toEqual([
      "7i128 - 3i128 - 2i128",
      "7i128 - (3i128 - 2i128)",
      "(7i128 + 3i128) * 2i128",
      "7i128 + 3i128 * 2i128",
      "(7i128 == 3i128) == 2i128",
      "7i128 << 3i128 & 2i128"
    ])
  })
})

describeRustc("operator values", () => {
  it(`evaluates ${cases.length} nested operator pairs to the value of their tree`, async () => {
    const results = await evaluateBytes(Array.map(cases, ({ node }) => `&(${print(node)}).to_le_bytes()`))
    expect(Array.map(results, (bytes) => Array.fromIterable(bytes))).toEqual(
      Array.map(cases, ({ value }) => le128(value))
    )
  })
})

describeRustc("boolean operator values", () => {
  it("evaluates comparisons and lazy booleans to the value of their tree", async () => {
    const results = await evaluateBytes(Array.map(boolCases, ({ node }) => `&[(${print(node)}) as u8]`))
    expect(Array.map(results, (bytes) => bytes[0] === 1)).toEqual(Array.map(boolCases, ({ value }) => value))
  })
})
