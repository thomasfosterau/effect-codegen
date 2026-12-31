import { describe, expect, it } from "@effect/vitest"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import { bin, bool, call, id, ident, int, printStatement, scalar } from "./build.ts"
import { hasValidator, invalid } from "./validate.ts"

const [firstIdent, secondIdent, total] = [ident("i"), ident("n"), ident("total")]
const comments = (leading: ReadonlyArray<Trivia.Comment>, trailing: ReadonlyArray<Trivia.Comment> = []) =>
  new Trivia.Trivia({ leading, trailing })

const body: ReadonlyArray<Ast.Statement> = [
  new Ast.Const({ name: id("limit"), value: int(8n, "u") }),
  new Ast.Let({ name: id("n"), type: scalar("u32"), value: call("min", ident("limit"), ident("count")) }),
  new Ast.Var({
    name: id("total"),
    value: int(0n, "u"),
    trivia: comments([new Trivia.LineComment({ text: "Running sum." })], [new Trivia.LineComment({ text: "u32" })])
  }),
  new Ast.Var({ name: id("scratch"), type: new Ast.ArrayType({ element: scalar("f32"), count: int(4n) }) }),
  new Ast.For({
    init: new Ast.Var({ name: id("i"), value: int(0n, "u") }),
    condition: bin("<", firstIdent, secondIdent),
    update: new Ast.Increment({ target: firstIdent }),
    body: [
      new Ast.If({
        condition: bin("==", bin("%", firstIdent, int(2n, "u")), int(0n, "u")),
        body: [new Ast.Continue({})],
        else: new Ast.If({
          condition: bin("&&", bin(">", firstIdent, int(5n, "u")), bin("<", total, int(100n, "u"))),
          body: [new Ast.Assign({ target: total, op: "+=", value: firstIdent })],
          else: new Ast.Block({ body: [new Ast.Break({})] })
        })
      })
    ]
  }),
  new Ast.Loop({
    body: [new Ast.Decrement({ target: total })],
    continuing: new Ast.Continuing({ body: [], breakIf: bin("<", total, int(10n, "u")) })
  }),
  new Ast.While({
    condition: bin(">", total, int(0n, "u")),
    body: [new Ast.Assign({ target: total, op: ">>=", value: int(1n, "u") })]
  }),
  new Ast.Switch({
    selector: total,
    clauses: [
      new Ast.SwitchClause({ selectors: [int(0n, "u"), int(1n, "u")], body: [new Ast.Discard({})] }),
      new Ast.SwitchClause({
        selectors: [int(2n, "u"), "default"],
        body: [new Ast.PhonyAssign({ value: call("abs", int(-3n)) })],
        trivia: comments([new Trivia.BlockComment({ text: "fall back" })])
      })
    ]
  }),
  new Ast.Loop({ body: [new Ast.Break({})] }),
  new Ast.For({ body: [new Ast.Break({})] }),
  new Ast.CallStatement({ call: call("note") }),
  new Ast.Block({ body: [] }),
  new Ast.If({ condition: bool(true), body: [], else: new Ast.Block({ body: [] }) }),
  new Ast.Assign({
    target: new Ast.Index({ base: ident("scratch"), index: int(0n) }),
    op: "=",
    value: call("f32", total),
    trivia: comments([new Trivia.DocComment({ text: "Keeps the result.\n\nFor later." })])
  }),
  new Ast.Return({ value: new Ast.Index({ base: ident("scratch"), index: int(0n) }) })
]

const printed = body.map((statement) => printStatement(statement)).join("\n")
const indented = printed.replaceAll(/^(?=.)/gm, "    ")

const clause = (selector: Ast.Expression | Ast.Default) => new Ast.SwitchClause({ selectors: [selector], body: [] })

describe("statements", () => {
  it("print every kind of function-body statement, with comments", () => {
    expect(printed).toMatchInlineSnapshot(`
      "const limit = 8u;
      let n: u32 = min(limit, count);
      // Running sum.
      var total = 0u; // u32
      var scratch: array<f32, 4>;
      for (var i = 0u; i < n; i++) {
          if i % 2u == 0u {
              continue;
          } else if i > 5u && total < 100u {
              total += i;
          } else {
              break;
          }
      }
      loop {
          total--;
          continuing {
              break if total < 10u;
          }
      }
      while total > 0u {
          total >>= 1u;
      }
      switch total {
          case 0u, 1u {
              discard;
          }
          /* fall back */
          case 2u, default {
              _ = abs(-3);
          }
      }
      loop {
          break;
      }
      for (;;) {
          break;
      }
      note();
      {}
      if true {} else {}
      // Keeps the result.
      //
      // For later.
      scratch[0] = f32(total);
      return scratch[0];"
    `)
  })

  it.skipIf(!hasValidator)("print as valid WGSL", () => {
    expect(
      invalid([`var<private> count: u32;\nfn note() {}\n@fragment\nfn main() -> @location(0) f32 {\n${indented}\n}\n`])
    ).toEqual([])
  })

  it("break long initializers onto an indented line", () => {
    const long = new Ast.Let({
      name: id("weighted"),
      value: bin(
        "+",
        bin("*", ident("firstWeight"), ident("firstValue")),
        bin("*", ident("secondWeight"), ident("secondValue"))
      )
    })
    expect(printStatement(long, 40)).toMatchInlineSnapshot(`
      "let weighted =
          firstWeight * firstValue +
          secondWeight * secondValue;"
    `)
  })

  it("can't build a switch without exactly one default, or a var with neither type nor value", () => {
    expect(() => new Ast.Switch({ selector: secondIdent, clauses: [clause(int(1n))] })).toThrow(
      "Schema validation failed"
    )
    expect(() => new Ast.Switch({ selector: secondIdent, clauses: [clause("default"), clause("default")] })).toThrow(
      "Schema validation failed"
    )
    expect(() => new Ast.Var({ name: id("x") })).toThrow("Schema validation failed")
  })
})
