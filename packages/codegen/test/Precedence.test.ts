import { describe, expect, it } from "@effect/vitest"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"

const add = Precedence.make(10, "left")
const sub = Precedence.make(10, "left")
const mul = Precedence.make(20, "left")
const pow = Precedence.make(30, "right")
const assign = Precedence.make(1, "right")
const eq = Precedence.make(5, "none")
const neg = Precedence.make(25, "right")
// Same level as `add` but grouping the other way, to test mixed associativity.
const cons = Precedence.make(10, "right")

describe("Precedence.needsParens", () => {
  it("never parenthesises a tighter child", () => {
    expect(Precedence.needsParens(add, mul, "left")).toBe(false)
    expect(Precedence.needsParens(add, mul, "right")).toBe(false)
    expect(Precedence.needsParens(eq, add, "left")).toBe(false)
  })

  it("always parenthesises a looser child", () => {
    expect(Precedence.needsParens(mul, add, "left")).toBe(true)
    expect(Precedence.needsParens(mul, add, "right")).toBe(true)
    expect(Precedence.needsParens(pow, assign, "right")).toBe(true)
  })

  it("left-associative: bare on the left, parenthesised on the right", () => {
    // (a - b) - c prints as a - b - c; a - (b - c) keeps its parentheses.
    expect(Precedence.needsParens(sub, sub, "left")).toBe(false)
    expect(Precedence.needsParens(sub, sub, "right")).toBe(true)
    expect(Precedence.needsParens(sub, add, "left")).toBe(false)
    expect(Precedence.needsParens(sub, add, "right")).toBe(true)
  })

  it("right-associative: bare on the right, parenthesised on the left", () => {
    // a ** (b ** c) prints as a ** b ** c; (a ** b) ** c keeps its parentheses.
    expect(Precedence.needsParens(pow, pow, "right")).toBe(false)
    expect(Precedence.needsParens(pow, pow, "left")).toBe(true)
  })

  it("non-associative: parenthesised on either side", () => {
    expect(Precedence.needsParens(eq, eq, "left")).toBe(true)
    expect(Precedence.needsParens(eq, eq, "right")).toBe(true)
  })

  it("mixed associativity at one level: parenthesised on either side", () => {
    expect(Precedence.needsParens(add, cons, "left")).toBe(true)
    expect(Precedence.needsParens(add, cons, "right")).toBe(true)
    expect(Precedence.needsParens(cons, add, "right")).toBe(true)
  })

  it("handles prefix operators, whose operand is on the right", () => {
    expect(Precedence.needsParens(neg, neg, "right")).toBe(false)
    expect(Precedence.needsParens(neg, add, "right")).toBe(true)
    // -a ** b: in languages where ** binds tighter than unary minus, no parentheses.
    expect(Precedence.needsParens(neg, pow, "right")).toBe(false)
  })
})
