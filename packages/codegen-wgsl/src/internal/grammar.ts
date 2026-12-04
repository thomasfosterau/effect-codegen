// WGSL's expression grammar is not a precedence ladder: shifts and bitwise
// operators take only unary operands, comparisons don't chain, and `&&`,
// `||`, `&`, `|` and `^` each chain only with themselves. So instead of
// `Precedence.needsParens`, each operand position names the forms it accepts.
import * as Match from "effect/Match"
import type * as Ast from "../Ast.ts"

type Rung = "primary" | "unary" | "multiplicative" | "additive" | "shift" | "relational"
type Chain = "&&" | "||" | "&" | "|" | "^"

/** The grammar production an expression prints as. */
export type Form = Rung | Chain

const rank: Record<Rung, number> = {
  primary: 0,
  unary: 1,
  multiplicative: 2,
  additive: 3,
  shift: 4,
  relational: 5
}

const binaryForm: Record<Ast.BinaryOperator, Form> = {
  "*": "multiplicative",
  "/": "multiplicative",
  "%": "multiplicative",
  "+": "additive",
  "-": "additive",
  "<<": "shift",
  ">>": "shift",
  "<": "relational",
  ">": "relational",
  "<=": "relational",
  ">=": "relational",
  "==": "relational",
  "!=": "relational",
  "&": "&",
  "|": "|",
  "^": "^",
  "&&": "&&",
  "||": "||"
}

// For each operator: the highest rung its left and right operands may be on.
// A chaining operator's left operand may also be the same operator.
const limits: Record<Ast.BinaryOperator, readonly [left: number, right: number]> = {
  "*": [2, 1],
  "/": [2, 1],
  "%": [2, 1],
  "+": [3, 2],
  "-": [3, 2],
  "<<": [1, 1],
  ">>": [1, 1],
  "<": [4, 4],
  ">": [4, 4],
  "<=": [4, 4],
  ">=": [4, 4],
  "==": [4, 4],
  "!=": [4, 4],
  "&": [1, 1],
  "|": [1, 1],
  "^": [1, 1],
  "&&": [5, 5],
  "||": [5, 5]
}

const isRung = (form: Form): form is Rung => form in rank

/** Whether a float prints with a leading `-`, which WGSL parses as negation. */
export const isNegativeFloat = (value: number): boolean => value < 0 || Object.is(value, -0)

/** The smallest `i32`, which has no literal: `2147483648i` overflows. */
export const i32Min = -(2n ** 31n)

const primary = (): Form => "primary"

/** The form `expr` prints as. */
export const formOf = (expr: Ast.Expression): Form =>
  Match.valueTags(expr, {
    IntLiteral: (lit): Form =>
      lit.value.value < 0n && !(lit.suffix === "i" && lit.value.value === i32Min) ? "unary" : "primary",
    FloatLiteral: (lit): Form => (isNegativeFloat(lit.value.value) ? "unary" : "primary"),
    BoolLiteral: primary,
    Ident: primary,
    Call: primary,
    Construct: primary,
    Index: primary,
    Member: primary,
    Unary: (): Form => "unary",
    Binary: (bin) => binaryForm[bin.op]
  })

const within = (form: Form, limit: number): boolean => isRung(form) && rank[form] <= limit

/** Whether `child` can be `op`'s operand on `side` without parentheses. */
export const fitsBinary = (op: Ast.BinaryOperator, side: "left" | "right", child: Form): boolean => {
  const [left, right] = limits[op]
  return side === "left" ? within(child, left) || (!isRung(binaryForm[op]) && child === op) : within(child, right)
}

/** Whether `child` can be a prefix operator's operand without parentheses. */
export const fitsUnary = (child: Form): boolean => within(child, rank.unary)

/** Whether `child` can be indexed or have a member taken without parentheses. */
export const fitsPostfix = (child: Form): boolean => child === "primary"

/** The ordering comparisons, whose `<` and `>` can read as template brackets. */
export const isOrdering = (op: Ast.BinaryOperator): boolean => op === "<" || op === ">" || op === "<=" || op === ">="
