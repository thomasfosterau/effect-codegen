// Precedence checked against rustc: every pair of binary operators, nested
// both ways, is printed, compiled and evaluated, and must give the value of
// the tree it was printed from.
import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import { ty } from "./support/build.ts"
import { describeRustc, evaluateBytes } from "./support/rustc.ts"

const print = (node: Ast.Expr) => Printer.print(RustPrinter.expr(node), { width: Infinity })

const num = (value: bigint) =>
  new Ast.ExprLit({ lit: new Ast.LitInt({ value: new Literal.IntegerLiteral({ value }), suffix: "i128" }) })
const bin = (left: Ast.Expr, op: Ast.BinOp, right: Ast.Expr) => new Ast.ExprBinary({ left, op, right })

const arithmetic = ["+", "-", "*", "/", "%", "&", "|", "^", "<<", ">>"] as const

const intOps: Record<(typeof arithmetic)[number], (l: bigint, r: bigint) => Option.Option<bigint>> = {
  "+": (l, r) => Option.some(l + r),
  "-": (l, r) => Option.some(l - r),
  "*": (l, r) => Option.some(l * r),
  "/": (l, r) => (r === 0n ? Option.none() : Option.some(l / r)),
  "%": (l, r) => (r === 0n ? Option.none() : Option.some(l % r)),
  "&": (l, r) => Option.some(l & r),
  "|": (l, r) => Option.some(l | r),
  "^": (l, r) => Option.some(l ^ r),
  "<<": (l, r) => (r < 0n || r >= 128n ? Option.none() : Option.some(BigInt.asIntN(128, l << r))),
  ">>": (l, r) => (r < 0n || r >= 128n ? Option.none() : Option.some(l >> r))
}

const isArithmetic = (op: Ast.BinOp): op is (typeof arithmetic)[number] => Arr.contains(arithmetic, op)

// Rust's i128 semantics, which BigInt shares for these operators; `None`
// where Rust would panic.
const evaluate = (node: Ast.Expr): Option.Option<bigint> => {
  if (P.isTagged(node, "ExprLit") && P.isTagged(node.lit, "LitInt")) return Option.some(node.lit.value.value)
  if (P.isTagged(node, "ExprUnary")) return Option.map(evaluate(node.expr), (v) => -v)
  if (P.isTagged(node, "ExprCast")) return evaluate(node.expr)
  if (P.isTagged(node, "ExprBinary") && isArithmetic(node.op)) {
    const op = intOps[node.op]
    return Option.flatMap(Option.all([evaluate(node.left), evaluate(node.right)]), ([l, r]) => op(l, r))
  }
  return Option.none()
}

const le128 = (value: bigint) => Arr.makeBy(16, (i) => Number((BigInt.asUintN(128, value) >> BigInt(i * 8)) & 0xffn))

const [a, b, c] = [num(7n), num(3n), num(2n)]
const pairs = Arr.flatMap(arithmetic, (op1) =>
  Arr.flatMap(arithmetic, (op2) => [bin(bin(a, op1, b), op2, c), bin(a, op1, bin(b, op2, c))])
)
const prefixed = [
  new Ast.ExprUnary({ op: "-", expr: bin(a, "+", b) }),
  bin(new Ast.ExprUnary({ op: "-", expr: a }), "*", b),
  new Ast.ExprCast({ expr: bin(a, "-", b), ty: ty("i128") }),
  bin(new Ast.ExprCast({ expr: a, ty: ty("i128") }), "<<", c),
  bin(a, "-", new Ast.ExprUnary({ op: "-", expr: b }))
]
const cases = Arr.getSomes(
  Arr.map([...pairs, ...prefixed], (node) => Option.map(evaluate(node), (value) => ({ node, value })))
)

const comparisons = ["==", "!=", "<", "<=", ">", ">="] as const
const compare: Record<(typeof comparisons)[number], (l: bigint, r: bigint) => boolean> = {
  "==": (l, r) => l === r,
  "!=": (l, r) => l !== r,
  "<": (l, r) => l < r,
  "<=": (l, r) => l <= r,
  ">": (l, r) => l > r,
  ">=": (l, r) => l >= r
}

// Comparisons of arithmetic, joined by `&&` and `||` nested both ways.
const boolCases = Arr.flatMap(comparisons, (cmp) =>
  Arr.flatMap(["&&", "||"] as const, (lazy) => {
    const left = bin(bin(a, "-", b), cmp, c)
    const right = bin(b, cmp, bin(a, "%", c))
    const l = compare[cmp](4n, 2n)
    const r = compare[cmp](3n, 1n)
    const join = (p: boolean, q: boolean) => (lazy === "&&" ? p && q : p || q)
    return [
      {
        node: bin(bin(left, lazy, right), lazy === "&&" ? "||" : "&&", left),
        value: lazy === "&&" ? join(l, r) || l : join(l, r) && l
      },
      {
        node: bin(left, lazy === "&&" ? "||" : "&&", bin(right, lazy, left)),
        value: lazy === "&&" ? l || join(r, l) : l && join(r, l)
      }
    ]
  })
)

describe("operator parenthesisation", () => {
  it("parenthesises only where grouping needs it", () => {
    expect(
      Arr.map(
        [
          bin(bin(a, "-", b), "-", c),
          bin(a, "-", bin(b, "-", c)),
          bin(bin(a, "+", b), "*", c),
          bin(a, "+", bin(b, "*", c)),
          bin(bin(a, "==", b), "==", c),
          bin(bin(a, "<<", b), "&", c)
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
  it(`evaluates ${cases.length} nested operator pairs to the value of their tree`, { timeout: 60_000 }, () => {
    const results = evaluateBytes(Arr.map(cases, ({ node }) => `&(${print(node)}).to_le_bytes()`))
    expect(Arr.map(results, (bytes) => Arr.fromIterable(bytes))).toEqual(Arr.map(cases, ({ value }) => le128(value)))
  })
})

describeRustc("boolean operator values", () => {
  it("evaluates comparisons and lazy booleans to the value of their tree", { timeout: 60_000 }, () => {
    const results = evaluateBytes(Arr.map(boolCases, ({ node }) => `&[(${print(node)}) as u8]`))
    expect(Arr.map(results, (bytes) => bytes[0] === 1)).toEqual(Arr.map(boolCases, ({ value }) => value))
  })
})
