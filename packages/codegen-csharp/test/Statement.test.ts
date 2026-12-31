import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-csharp/Literal"
import * as CSharpPrinter from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Array from "effect/Array"
import {
  array,
  assign,
  binary,
  block,
  call,
  exprStatement,
  id,
  ifElse,
  int,
  local,
  member,
  named,
  parameter,
  pointer,
  predefined,
  postfix,
  prefix,
  ref,
  returns,
  string,
  writeLine
} from "./utils/Build.ts"
import * as Roslyn from "./utils/Roslyn.ts"

const num = (value: number): Ast.Expression => Literal.integer(BigInt(value))
const text = (value: string): Ast.Expression => Literal.string(value)
const print = (statements: ReadonlyArray<Ast.Statement>): string =>
  Printer.print(Doc.join(Array.map(statements, CSharpPrinter.statement), Doc.hardline))

const declare = (name: string, initializer: Ast.Expression): Ast.VariableDeclaration =>
  new Ast.VariableDeclaration({
    type: "var",
    variables: [new Ast.VariableDeclarator({ identifier: id(name), initializer })]
  })

const counting = (name: string, to: Ast.Expression, body: Ast.Statement): Ast.For =>
  new Ast.For({
    initializer: declare(name, num(0)),
    condition: binary(ref(name), "<", to),
    incrementors: [postfix("++", ref(name))],
    statement: body
  })

const newArray = (...values: ReadonlyArray<Ast.Expression>): Ast.ImplicitArrayCreation =>
  new Ast.ImplicitArrayCreation({
    dimensions: 1,
    initializer: new Ast.Initializer({ kind: "array", expressions: values })
  })

const tuple = (...values: ReadonlyArray<Ast.Expression>): Ast.Tuple =>
  new Ast.Tuple({ arguments: Array.map(values, (expression) => new Ast.Argument({ refKind: "none", expression })) })

const caseOf = (value: Ast.Expression): Ast.SwitchLabel =>
  new Ast.SwitchLabel({ pattern: new Ast.ConstantPattern({ expression: value }) })

const defaultLabel = new Ast.SwitchLabel({})

// A program whose output exercises every statement a top-level program can hold.
const program: ReadonlyArray<readonly [Ast.Statement, string]> = [
  [
    new Ast.LocalFunction({
      returnType: int,
      identifier: id("Fact"),
      parameters: [parameter("n", int)],
      body: new Ast.Conditional({
        condition: binary(ref("n"), "<=", num(1)),
        whenTrue: num(1),
        whenFalse: binary(ref("n"), "*", call("Fact", binary(ref("n"), "-", num(1))))
      })
    }),
    ""
  ],
  [writeLine(call("Fact", num(5))), "120"],
  [local("total", num(0)), ""],
  [
    counting(
      "i",
      num(10),
      block(
        ifElse(binary(binary(ref("i"), "%", num(2)), "==", num(0)), new Ast.Continue({})),
        ifElse(binary(ref("i"), ">", num(7)), new Ast.Break({})),
        exprStatement(assign(ref("total"), ref("i"), "+="))
      )
    ),
    ""
  ],
  [writeLine(ref("total")), "16"],
  [local("n", num(3)), ""],
  [new Ast.While({ condition: binary(ref("n"), ">", num(0)), statement: exprStatement(postfix("--", ref("n"))) }), ""],
  [writeLine(ref("n")), "0"],
  [
    new Ast.Do({ statement: block(exprStatement(postfix("++", ref("n")))), condition: binary(ref("n"), "<", num(5)) }),
    ""
  ],
  [writeLine(ref("n")), "5"],
  [
    new Ast.ForEach({
      isAwait: false,
      type: "var",
      designation: new Ast.ParenthesizedDesignation({ variables: [id("k"), id("v")] }),
      expression: newArray(tuple(num(1), num(2)), tuple(num(3), num(4))),
      statement: writeLine(binary(ref("k"), "*", ref("v")))
    }),
    "2\n12"
  ],
  // The else belongs to the outer if, so the inner one needs braces.
  [
    new Ast.ForEach({
      isAwait: false,
      type: int,
      designation: id("x"),
      expression: newArray(num(0), num(1), num(2)),
      statement: ifElse(
        binary(ref("x"), ">", num(0)),
        ifElse(binary(ref("x"), ">", num(1)), writeLine(text("big"))),
        writeLine(text("zero"))
      )
    }),
    "zero\nbig"
  ],
  [
    ifElse(
      binary(ref("n"), "==", num(4)),
      writeLine(text("four")),
      ifElse(binary(ref("n"), "==", num(5)), writeLine(text("five")), writeLine(text("neither")))
    ),
    "five"
  ],
  [
    new Ast.Switch({
      expression: ref("n"),
      sections: [
        new Ast.SwitchSection({
          labels: [
            new Ast.SwitchLabel({
              pattern: new Ast.ConstantPattern({ expression: num(5) }),
              whenClause: binary(ref("total"), ">", num(0))
            })
          ],
          statements: [writeLine(text("case five")), new Ast.Goto({ target: { case: num(6) } })]
        }),
        new Ast.SwitchSection({
          labels: [caseOf(num(6)), caseOf(num(7))],
          statements: [block(writeLine(text("case six")), new Ast.Break({}))]
        }),
        new Ast.SwitchSection({
          labels: [defaultLabel],
          statements: [writeLine(text("default")), new Ast.Break({})]
        })
      ]
    }),
    "case five\ncase six"
  ],
  [
    new Ast.Try({
      block: block(
        new Ast.Throw({
          expression: new Ast.ObjectCreation({
            type: named("System.InvalidOperationException"),
            arguments: [new Ast.Argument({ refKind: "none", expression: text("boom") })]
          })
        })
      ),
      catches: [
        new Ast.Catch({
          type: named("System.InvalidOperationException"),
          identifier: id("e"),
          filter: binary(member(ref("e"), "Message"), "==", text("boom")),
          block: block(writeLine(text("caught")))
        }),
        new Ast.Catch({ block: block(writeLine(text("anything"))) })
      ],
      finally: block(writeLine(text("finally")))
    }),
    "caught\nfinally"
  ],
  [
    new Ast.Try({
      block: block(
        new Ast.Try({
          block: block(
            new Ast.Throw({ expression: new Ast.ObjectCreation({ type: named("System.Exception"), arguments: [] }) })
          ),
          catches: [new Ast.Catch({ type: named("System.Exception"), block: block(new Ast.Throw({})) })]
        })
      ),
      catches: [new Ast.Catch({ block: block(writeLine(text("rethrown"))) })]
    }),
    "rethrown"
  ],
  [
    new Ast.Using({
      isAwait: false,
      resource: declare("writer", new Ast.ObjectCreation({ type: named("System.IO.StringWriter"), arguments: [] })),
      statement: block(exprStatement(call(member(ref("writer"), "Write"), text("used"))), writeLine(ref("writer")))
    }),
    "used"
  ],
  [
    new Ast.Lock({
      expression: new Ast.ObjectCreation({ type: predefined("object"), arguments: [] }),
      statement: writeLine(text("locked"))
    }),
    "locked"
  ],
  [
    new Ast.KeywordBlock({
      keyword: "unchecked",
      block: block(writeLine(binary(member(int, "MaxValue"), "+", num(1))))
    }),
    "-2147483648"
  ],
  [new Ast.Goto({ target: id("end") }), ""],
  [writeLine(text("skipped")), ""],
  [new Ast.Labeled({ identifier: id("end"), statement: writeLine(text("end")) }), "end"],
  [
    new Ast.LocalFunction({
      modifiers: ["static"],
      returnType: named("System.Collections.Generic.IEnumerable", int),
      identifier: id("Count"),
      parameters: [parameter("to", int)],
      body: block(counting("i", ref("to"), new Ast.Yield({ expression: ref("i") })), new Ast.Yield({}))
    }),
    ""
  ],
  [writeLine(call(member(string, "Join"), text(","), call("Count", num(3)))), "0,1,2"],
  [new Ast.EmptyStatement({}), ""],
  [block(), ""]
]

// Statements that need more than a top-level program to run.
const parsedOnly: ReadonlyArray<Ast.Statement> = [
  new Ast.LocalDeclaration({
    kind: "const",
    declaration: new Ast.VariableDeclaration({
      type: int,
      variables: [
        new Ast.VariableDeclarator({ identifier: id("a"), initializer: num(1) }),
        new Ast.VariableDeclarator({ identifier: id("b"), initializer: num(2) })
      ]
    })
  }),
  new Ast.LocalDeclaration({ kind: "await using", declaration: declare("stream", call("Open")) }),
  new Ast.LocalDeclaration({
    kind: "plain",
    declaration: new Ast.VariableDeclaration({
      type: array(int, 1),
      variables: [new Ast.VariableDeclarator({ identifier: id("values") })]
    })
  }),
  new Ast.For({
    initializer: [assign(ref("i"), num(0)), assign(ref("j"), num(10))],
    condition: binary(ref("i"), "<", ref("j")),
    incrementors: [postfix("++", ref("i")), postfix("--", ref("j"))],
    statement: new Ast.EmptyStatement({})
  }),
  new Ast.For({ statement: block(new Ast.Break({})) }),
  new Ast.ForEach({
    isAwait: true,
    type: "var",
    designation: id("item"),
    expression: call("ReadAllAsync"),
    statement: block()
  }),
  new Ast.Using({ isAwait: true, resource: call("Acquire"), statement: new Ast.EmptyStatement({}) }),
  new Ast.KeywordBlock({
    keyword: "unsafe",
    block: block(
      new Ast.Fixed({
        declaration: new Ast.VariableDeclaration({
          type: pointer(int),
          variables: [new Ast.VariableDeclarator({ identifier: id("p"), initializer: ref("values") })]
        }),
        statement: exprStatement(assign(prefix("*", ref("p")), num(1)))
      })
    )
  }),
  new Ast.While({
    condition: Literal.boolean(true),
    statement: ifElse(ref("done"), new Ast.Break({}), new Ast.Continue({}))
  }),
  new Ast.Switch({
    expression: ref("shape"),
    sections: [
      new Ast.SwitchSection({
        labels: [
          new Ast.SwitchLabel({ pattern: new Ast.DeclarationPattern({ type: named("Circle"), designation: id("c") }) })
        ],
        statements: [returns(member(ref("c"), "Radius"))]
      }),
      new Ast.SwitchSection({
        labels: [defaultLabel],
        statements: [new Ast.Goto({ target: "default" })]
      })
    ]
  }),
  new Ast.Switch({ expression: ref("empty"), sections: [] }),
  new Ast.LocalFunction({
    modifiers: ["async"],
    returnType: named("System.Threading.Tasks.Task"),
    identifier: id("RunAsync"),
    typeParameters: [new Ast.TypeParameter({ variance: "none", identifier: id("T") })],
    parameters: [parameter("value", named("T"))],
    constraints: [
      new Ast.TypeParameterConstraintClause({
        name: id("T"),
        constraints: [new Ast.ClassOrStructConstraint({ kind: "class", isNullable: false })]
      })
    ],
    body: block(exprStatement(new Ast.Await({ expression: call("Delay") })))
  })
]

const comments = (leading: ReadonlyArray<Trivia.Comment>, trailing: ReadonlyArray<Trivia.Comment>) =>
  new Trivia.Trivia({ leading, trailing })

describe("Printer.statement", () => {
  it("prints every statement kind", ({ expect }) => {
    expect(print([...Array.map(program, ([statement]) => statement), ...parsedOnly])).toMatchSnapshot()
  })

  it("prints the comments around statements", ({ expect }) => {
    expect(
      print([
        new Ast.LocalDeclaration({
          kind: "plain",
          declaration: declare("count", num(0)),
          trivia: comments(
            [new Trivia.LineComment({ text: "Start from zero." })],
            [new Trivia.LineComment({ text: "not one" })]
          )
        }),
        new Ast.Return({
          expression: ref("count"),
          trivia: comments(
            [new Trivia.BlockComment({ text: " multi\n line " })],
            [new Trivia.BlockComment({ text: " done " })]
          )
        })
      ])
    ).toMatchSnapshot()
  })

  it("braces an if whose else would otherwise attach to it", ({ expect }) => {
    const dangling = ifElse(
      ref("a"),
      new Ast.While({ condition: ref("b"), statement: ifElse(ref("c"), writeLine(num(1))) }),
      writeLine(num(2))
    )
    expect(print([dangling])).toMatchSnapshot()
  })
})

layer(NodeServices.layer)("statements under Roslyn", (roslyn) => {
  roslyn.effect("runs a program using every statement", (ctx) =>
    Roslyn.expectOutput(
      ctx,
      print(Array.map(program, ([statement]) => statement)),
      Array.flatMap(program, ([, output]) => (output === "" ? [] : [`${output}\n`])).join("")
    )
  )

  roslyn.effect("parses the statements a program can't run", (ctx) => Roslyn.expectParses(ctx, print(parsedOnly)))
})
