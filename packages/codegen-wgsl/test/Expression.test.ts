import { describe, expect, it } from "@effect/vitest"
import * as Record from "effect/Record"
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import { bin, bool, call, float, id, ident, int, printExpression, scalar, un, vec } from "./build.ts"
import { hasValidator, invalid } from "./validate.ts"

const [first, second, third, fourth] = [ident("a"), ident("b"), ident("c"), ident("d")]
const [part, query, result] = [ident("p"), ident("q"), ident("r")]
const [item, other, state] = [ident("x"), ident("y"), ident("s")]
const member = (base: Ast.Expression, name: string) => new Ast.Member({ base, member: id(name) })
const index = (base: Ast.Expression, at: Ast.Expression) => new Ast.Index({ base, index: at })

// Declares every name the cases use; each case is checked as `_ = <expr>;`.
const module = (expr: string) => `enable f16;
var<private> a: i32; var<private> b: i32; var<private> c: i32; var<private> d: i32;
var<private> p: bool; var<private> q: bool; var<private> r: bool;
var<private> x: u32; var<private> y: u32; var<private> s: u32;
var<private> v: vec4<f32>; var<private> arr: array<i32, 4>;
fn g(n: i32) -> i32 { return n; }
fn f() {
  var m = 0i;
  let pv = &v;
  _ = ${expr};
}
`

const cases = {
  "left-associative chain": bin("-", bin("-", first, second), third),
  "right operand of the same operator": bin("-", first, bin("-", second, third)),
  "looser operand": bin("*", bin("+", first, second), third),
  "multiplicative right operand": bin("*", first, bin("/", second, third)),
  "additive under shift": bin("<<", bin("+", item, other), state),
  "shift under shift": bin("<<", item, bin(">>", other, state)),
  "shift under comparison": bin("<", bin("<<", item, state), other),
  "bitwise chain": bin("&", bin("&", first, second), third),
  "bitwise right chain": bin("&", first, bin("&", second, third)),
  "mixed bitwise": bin("|", bin("&", first, second), third),
  "arithmetic under bitwise": bin("^", bin("+", first, second), un("-", third)),
  "bitwise under arithmetic": bin("+", bin("&", first, second), third),
  "bitwise under comparison": bin("==", bin("&", first, second), third),
  "logical chain": bin("&&", bin("&&", part, query), result),
  "mixed logical": bin("||", bin("&&", part, query), result),
  "mixed logical on the right": bin("||", part, bin("&&", query, result)),
  "comparisons under logical": bin("&&", bin("<", first, second), bin(">=", third, fourth)),
  "chained comparison": bin("==", bin("<", first, second), part),
  "logical under comparison": bin("!=", bin("||", part, query), result),
  "negated sum": un("-", bin("+", first, second)),
  "negated negation": un("-", un("-", first)),
  "negated negative literal": un("-", int(-1n)),
  "not comparison": un("!", bin("<", first, second)),
  dereference: un("*", un("&", ident("m"))),
  "member of a dereference": member(un("*", ident("pv")), "x"),
  "member of a negation": member(un("-", ident("v")), "xy"),
  "index by a sum": index(ident("arr"), bin("+", first, int(1n))),
  "negative literal operand": bin("-", first, int(-1n, "i")),
  "comparison as an argument": call("select", first, second, bin("<", first, second)),
  "comparisons inside logical arguments": call("select", first, second, bin("&&", part, bin(">", third, fourth))),
  "comparison inside a nested argument": call("g", call("select", first, second, bin("<=", first, second))),
  "comparison of calls": bin("<", call("g", first), call("g", second)),
  bitcast: new Ast.Call({ callee: id("bitcast"), templateArgs: [scalar("u32")], args: [first] }),
  construct: new Ast.Construct({ type: vec(3, "f32"), args: [float(1), float(2.5, "f"), float(-0)] })
}

const literals: ReadonlyArray<Ast.Expression> = [
  int(0n),
  int(42n, "u"),
  int(-7n, "i"),
  int(-(2n ** 31n), "i"),
  int(2n ** 32n - 1n, "u"),
  int(2n ** 63n - 1n),
  float(0.5),
  float(1e21),
  float(1.5e-7, "f"),
  float(65504, "h"),
  float(-0),
  bool(true)
]

describe("expressions", () => {
  it("parenthesise where WGSL's grammar requires it, and only there", () => {
    expect(Record.map(cases, (expr: Ast.Expression) => printExpression(expr))).toMatchInlineSnapshot(`
      {
        "additive under shift": "(x + y) << s",
        "arithmetic under bitwise": "(a + b) ^ -c",
        "bitcast": "bitcast<u32>(a)",
        "bitwise chain": "a & b & c",
        "bitwise right chain": "a & (b & c)",
        "bitwise under arithmetic": "(a & b) + c",
        "bitwise under comparison": "(a & b) == c",
        "chained comparison": "(a < b) == p",
        "comparison as an argument": "select(a, b, (a < b))",
        "comparison inside a nested argument": "g(select(a, b, (a <= b)))",
        "comparison of calls": "g(a) < g(b)",
        "comparisons inside logical arguments": "select(a, b, p && (c > d))",
        "comparisons under logical": "a < b && c >= d",
        "construct": "vec3<f32>(1.0, 2.5f, -0.0)",
        "dereference": "*&m",
        "index by a sum": "arr[a + 1]",
        "left-associative chain": "a - b - c",
        "logical chain": "p && q && r",
        "logical under comparison": "(p || q) != r",
        "looser operand": "(a + b) * c",
        "member of a dereference": "(*pv).x",
        "member of a negation": "(-v).xy",
        "mixed bitwise": "(a & b) | c",
        "mixed logical": "(p && q) || r",
        "mixed logical on the right": "p || (q && r)",
        "multiplicative right operand": "a * (b / c)",
        "negated negation": "-(-a)",
        "negated negative literal": "-(-1)",
        "negated sum": "-(a + b)",
        "negative literal operand": "a - -1i",
        "not comparison": "!(a < b)",
        "right operand of the same operator": "a - (b - c)",
        "shift under comparison": "x << s < y",
        "shift under shift": "x << (y >> s)",
      }
    `)
  })

  it("print literals with their suffixes, and i32's minimum without overflow", () => {
    expect(literals.map((lit) => printExpression(lit))).toMatchInlineSnapshot(`
      [
        "0",
        "42u",
        "-7i",
        "i32(-2147483648)",
        "4294967295u",
        "9223372036854775807",
        "0.5",
        "1e+21",
        "1.5e-7f",
        "65504.0h",
        "-0.0",
        "true",
      ]
    `)
  })

  it.skipIf(!hasValidator)("print as valid WGSL", () => {
    expect(invalid([...Record.values(cases), ...literals].map((expr) => module(printExpression(expr))))).toEqual([])
  })

  it("break long argument lists one per line", () => {
    const long = call(
      "g",
      bin("+", bin("*", ident("aVeryLongName"), ident("anotherLongName")), ident("yetAnotherName"))
    )
    expect(printExpression(call("select", long, long, bin("<", first, second)), 40)).toMatchInlineSnapshot(`
      "select(
        g(
          aVeryLongName * anotherLongName +
          yetAnotherName,
        ),
        g(
          aVeryLongName * anotherLongName +
          yetAnotherName,
        ),
        (a < b),
      )"
    `)
  })

  it("can't build literals outside their type's range", () => {
    expect(() => int(2n ** 31n, "i")).toThrow("Schema validation failed")
    expect(() => int(-1n, "u")).toThrow("Schema validation failed")
    expect(() => int(-(2n ** 63n))).toThrow("Schema validation failed")
    expect(() => float(65520, "h")).toThrow("Schema validation failed")
    expect(() => float(1e39, "f")).toThrow("Schema validation failed")
  })
})
