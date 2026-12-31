import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Array from "effect/Array"
import { id, inFunction, named, ref } from "./utils/build.ts"
import { expectParses } from "./utils/swiftc.ts"

const ident = (name: string) => new Ast.IdentifierPattern({ identifier: id(name) })
const letP = (pattern: Ast.Pattern) => new Ast.ValueBindingPattern({ bindingSpecifier: "let", pattern })
const enumCase = (name: string, ...values: ReadonlyArray<Ast.Pattern>) =>
  Array.match(values, {
    onEmpty: () => new Ast.EnumCasePattern({ caseName: id(name) }),
    onNonEmpty: (patterns) =>
      new Ast.EnumCasePattern({
        caseName: id(name),
        associatedValues: new Ast.TuplePattern({
          elements: Array.map(patterns, (pattern) => new Ast.TuplePatternElement({ pattern }))
        })
      })
  })
const ret = (expression?: Ast.Expr) =>
  expression === undefined ? new Ast.ReturnStmt({}) : new Ast.ReturnStmt({ expression })
const printCall = (...args: ReadonlyArray<Ast.Expr>) => Ast.stmt(Ast.call(ref("print"), args))

const items = ref("items")
const containsBig = Ast.call(
  Ast.member(items, id("contains")),
  [],
  Ast.closure([Ast.stmt(Ast.infix(Ast.reference("$0"), ">", Ast.integer(10n)))])
)

const body: ReadonlyArray<Ast.Stmt> = [
  new Ast.GuardStmt({
    conditions: [
      new Ast.OptionalBindingCondition({
        bindingSpecifier: "let",
        pattern: ident("first"),
        initializer: Ast.member(items, id("first"))
      }),
      Ast.infix(ref("first"), ">", Ast.integer(0n))
    ],
    body: [ret()]
  }),
  Ast.stmt(
    new Ast.IfExpr({
      conditions: [new Ast.OptionalBindingCondition({ bindingSpecifier: "let", pattern: ident("name") })],
      body: [printCall(ref("name"))],
      elseBody: new Ast.IfExpr({
        conditions: [containsBig],
        body: [printCall(Ast.string(["big"]))],
        elseBody: { statements: [printCall(Ast.string(["small"]))] }
      })
    })
  ),
  Ast.stmt(
    new Ast.IfExpr({
      conditions: [
        new Ast.MatchingPatternCondition({ pattern: letP(enumCase("some", ident("x"))), initializer: ref("maybe") })
      ],
      body: [printCall(ref("x"))]
    })
  ),
  Ast.stmt(
    new Ast.SwitchExpr({
      subject: ref("result"),
      cases: [
        new Ast.SwitchCase({
          items: [new Ast.SwitchCaseItem({ pattern: enumCase("success", letP(ident("value"))) })],
          statements: [printCall(ref("value"))]
        }),
        new Ast.SwitchCase({
          items: [
            new Ast.SwitchCaseItem({
              pattern: enumCase(
                "failure",
                letP(new Ast.AsTypePattern({ pattern: ident("error"), type: named("URLError") }))
              ),
              whereClause: Ast.member(ref("error"), id("isRetryable"))
            }),
            new Ast.SwitchCaseItem({ pattern: enumCase("failure", letP(ident("error"))) })
          ],
          statements: [new Ast.FallThroughStmt({})]
        }),
        new Ast.SwitchCase({
          items: [
            new Ast.SwitchCaseItem({
              pattern: new Ast.ExpressionPattern({ expression: Ast.infix(Ast.integer(1n), "...", Ast.integer(5n)) })
            })
          ],
          statements: [new Ast.BreakStmt({})]
        }),
        new Ast.SwitchCase({ statements: [new Ast.BreakStmt({})] })
      ]
    })
  ),
  new Ast.LabeledStmt({
    label: id("outer"),
    statement: new Ast.ForStmt({
      pattern: new Ast.TuplePattern({
        elements: [
          new Ast.TuplePatternElement({ pattern: ident("i") }),
          new Ast.TuplePatternElement({ pattern: new Ast.WildcardPattern({}) })
        ]
      }),
      sequence: Ast.call(Ast.member(items, id("enumerated"))),
      whereClause: Ast.infix(ref("i"), ">", Ast.integer(0n)),
      body: [
        new Ast.WhileStmt({ conditions: [Ast.boolean(true)], body: [new Ast.ContinueStmt({ label: id("outer") })] }),
        new Ast.BreakStmt({ label: id("outer") })
      ]
    })
  }),
  new Ast.ForStmt({
    pattern: ident("x"),
    sequence: Ast.call(Ast.member(items, id("filter")), [], Ast.closure([Ast.stmt(Ast.boolean(true))])),
    body: []
  }),
  new Ast.RepeatStmt({
    body: [Ast.stmt(Ast.infix(ref("n"), "-=", Ast.integer(1n)))],
    condition: Ast.infix(ref("n"), ">", Ast.integer(0n))
  }),
  new Ast.DeferStmt({ body: [printCall(Ast.string(["done"]))] }),
  new Ast.DoStmt({
    body: [Ast.stmt(new Ast.TryExpr({ expression: Ast.call(ref("run")) }))],
    catchClauses: [
      new Ast.CatchClause({
        catchItems: [new Ast.CatchItem({ pattern: new Ast.IsTypePattern({ type: named("CancellationError") }) })],
        body: []
      }),
      new Ast.CatchClause({ catchItems: [], body: [new Ast.ThrowStmt({ expression: ref("error") })] })
    ]
  }),
  Ast.stmt(
    Ast.infix(
      ref("label"),
      "=",
      new Ast.IfExpr({
        conditions: [ref("flag")],
        body: [Ast.stmt(Ast.string(["on"]))],
        elseBody: { statements: [Ast.stmt(Ast.string(["off"]))] }
      })
    )
  ),
  ret(Ast.integer(0n))
]

const longGuard = new Ast.GuardStmt({
  conditions: [
    new Ast.OptionalBindingCondition({
      bindingSpecifier: "let",
      pattern: ident("configuration"),
      initializer: ref("loadedConfiguration")
    }),
    new Ast.OptionalBindingCondition({
      bindingSpecifier: "var",
      pattern: ident("session"),
      initializer: ref("currentSession")
    }),
    Ast.member(ref("session"), id("isValid"))
  ],
  body: [ret()]
})

describe("Swift statements", () => {
  it("prints every statement, with conditions holding closures in parentheses", ({ expect }) => {
    expect(inFunction("example", body)).toMatchSnapshot()
  })

  it("breaks long conditions one per line", ({ expect }) => {
    expect(inFunction("check", [longGuard], 60)).toMatchSnapshot()
  })
})

layer(NodeServices.layer)("Swift statements under swiftc", (swiftc) => {
  swiftc.effect("parses every statement", () =>
    expectParses(`${inFunction("example", body)}\n${inFunction("check", [longGuard], 60)}`)
  )
})
