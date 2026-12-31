import { describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Array from "effect/Array"
import {
  binary,
  block,
  call,
  declare,
  dot,
  expr,
  id,
  ident,
  name,
  num,
  number,
  ret,
  str,
  string,
  unknown
} from "./utils/Build.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (node: Ast.Statement, width = 80): string => Printer.print(TypeScriptPrinter.statement(node), { width })

const parses = (nodes: ReadonlyArray<Ast.Statement>): ReadonlyArray<string> =>
  TypeScriptSyntax.errors({
    "statements.ts": ["export async function f() {", ...Array.map(nodes, (node) => print(node)), "}"].join("\n")
  })

const firstIdentifierReference = ident("a")
const secondIdentifierReference = ident("b")
const log = (value: Ast.Expression) => expr(call(dot(ident("console"), "log"), value))

const list = (kind: Ast.VariableKind, ...declarations: Array.NonEmptyReadonlyArray<Ast.VariableDeclaration>) =>
  new Ast.VariableDeclarationList({ kind, declarations })

// One of every statement node, each with its options.
const everyStatement: ReadonlyArray<Ast.Statement> = [
  block(),
  block(log(firstIdentifierReference), log(secondIdentifierReference)),
  declare("x", num(1)),
  declare("y", undefined, "let"),
  new Ast.VariableStatement({
    declarationList: list(
      "let",
      new Ast.VariableDeclaration({ name: id("first"), type: number, initializer: num(1) }),
      new Ast.VariableDeclaration({ name: id("second"), isDefinite: true, type: string })
    )
  }),
  declare(
    new Ast.ObjectBindingPattern({
      elements: [
        new Ast.BindingElement({ name: id("p") }),
        new Ast.BindingElement({ propertyName: name("default"), name: id("q"), initializer: num(0) }),
        new Ast.BindingElement({ isRest: true, name: id("others") })
      ]
    }),
    firstIdentifierReference
  ),
  declare(
    new Ast.ArrayBindingPattern({
      elements: [
        new Ast.BindingElement({ name: id("head") }),
        new Ast.OmittedExpression({}),
        new Ast.BindingElement({
          name: new Ast.ArrayBindingPattern({ elements: [new Ast.BindingElement({ name: id("nested") })] })
        }),
        new Ast.BindingElement({ isRest: true, name: id("tail") })
      ]
    }),
    secondIdentifierReference
  ),
  declare(
    new Ast.ArrayBindingPattern({
      elements: [new Ast.BindingElement({ name: id("only") }), new Ast.OmittedExpression({})]
    }),
    secondIdentifierReference
  ),
  declare("resource", call("open"), "using"),
  declare("handle", call("openAsync"), "await using"),
  log(str("hello")),
  new Ast.IfStatement({ expression: firstIdentifierReference, thenStatement: block(log(firstIdentifierReference)) }),
  new Ast.IfStatement({
    expression: firstIdentifierReference,
    thenStatement: log(firstIdentifierReference),
    elseStatement: log(secondIdentifierReference)
  }),
  new Ast.IfStatement({
    expression: firstIdentifierReference,
    thenStatement: block(log(firstIdentifierReference)),
    elseStatement: new Ast.IfStatement({
      expression: secondIdentifierReference,
      thenStatement: block(log(secondIdentifierReference)),
      elseStatement: block()
    })
  }),
  new Ast.DoStatement({ statement: block(log(firstIdentifierReference)), expression: firstIdentifierReference }),
  new Ast.DoStatement({ statement: log(firstIdentifierReference), expression: firstIdentifierReference }),
  new Ast.WhileStatement({ expression: firstIdentifierReference, statement: block(new Ast.BreakStatement({})) }),
  new Ast.ForStatement({
    initializer: list("let", new Ast.VariableDeclaration({ name: id("i"), initializer: num(0) })),
    condition: binary(ident("i"), "<", num(10)),
    incrementor: new Ast.PostfixUnaryExpression({ operand: ident("i"), operator: "++" }),
    statement: block(new Ast.ContinueStatement({}))
  }),
  new Ast.ForStatement({ statement: block(new Ast.BreakStatement({})) }),
  new Ast.ForInStatement({
    initializer: list("const", new Ast.VariableDeclaration({ name: id("key") })),
    expression: firstIdentifierReference,
    statement: log(ident("key"))
  }),
  new Ast.ForOfStatement({
    initializer: list("const", new Ast.VariableDeclaration({ name: id("item") })),
    expression: firstIdentifierReference,
    statement: block(log(ident("item")))
  }),
  new Ast.ForOfStatement({
    isAwait: true,
    initializer: list("const", new Ast.VariableDeclaration({ name: id("chunk") })),
    expression: firstIdentifierReference,
    statement: block()
  }),
  new Ast.ForOfStatement({
    initializer: dot(firstIdentifierReference, "current"),
    expression: secondIdentifierReference,
    statement: block()
  }),
  new Ast.LabeledStatement({
    label: id("outer"),
    statement: new Ast.WhileStatement({
      expression: firstIdentifierReference,
      statement: block(
        new Ast.BreakStatement({ label: id("outer") }),
        new Ast.ContinueStatement({ label: id("outer") })
      )
    })
  }),
  ret(),
  ret(firstIdentifierReference),
  new Ast.ThrowStatement({
    expression: new Ast.NewExpression({ expression: ident("Error"), arguments: [str("failed")] })
  }),
  new Ast.SwitchStatement({
    expression: firstIdentifierReference,
    clauses: [
      new Ast.CaseClause({ expression: num(1) }),
      new Ast.CaseClause({
        expression: num(2),
        statements: [log(firstIdentifierReference), new Ast.BreakStatement({})]
      }),
      new Ast.CaseClause({ expression: num(3), statements: [block(ret(secondIdentifierReference))] }),
      new Ast.DefaultClause({ statements: [ret()] })
    ]
  }),
  new Ast.SwitchStatement({ expression: firstIdentifierReference }),
  new Ast.TryStatement({
    tryBlock: block(log(firstIdentifierReference)),
    catchClause: new Ast.CatchClause({
      variableDeclaration: id("error"),
      type: unknown,
      block: block(log(ident("error")))
    }),
    finallyBlock: block(log(secondIdentifierReference))
  }),
  new Ast.TryStatement({ tryBlock: block(), catchClause: new Ast.CatchClause({ block: block() }) }),
  new Ast.TryStatement({ tryBlock: block(), finallyBlock: block() }),
  new Ast.EmptyStatement({}),
  new Ast.DebuggerStatement({})
]

// Tests run concurrently, so each asserts through its own `expect`.
describe("statements", () => {
  it("prints every statement node", ({ expect }) => {
    expect(Array.map(everyStatement, (node) => print(node))).toMatchSnapshot()
  })

  it("parses every statement node", ({ expect }) => {
    expect(parses(everyStatement)).toEqual([])
  })

  it("refuses a try without catch or finally", ({ expect }) => {
    expect(() => new Ast.TryStatement({ tryBlock: block() })).toThrow()
  })
})

describe("grammar", () => {
  it("braces a then-branch that an else would otherwise attach to", ({ expect }) => {
    const node = new Ast.IfStatement({
      expression: firstIdentifierReference,
      thenStatement: new Ast.IfStatement({
        expression: secondIdentifierReference,
        thenStatement: log(secondIdentifierReference)
      }),
      elseStatement: log(firstIdentifierReference)
    })
    expect(print(node)).toBe("if (a) {\n  if (b) console.log(b);\n} else console.log(a);")
    expect(parses([node])).toEqual([])
  })

  it("parenthesises `in` in a for loop's initializer", ({ expect }) => {
    const node = new Ast.ForStatement({
      initializer: list(
        "let",
        new Ast.VariableDeclaration({ name: id("x"), initializer: binary(str("key"), "in", firstIdentifierReference) })
      ),
      statement: block(new Ast.BreakStatement({}))
    })
    const assignment = new Ast.ForStatement({
      initializer: binary(ident("y"), "=", binary(str("key"), "in", firstIdentifierReference)),
      statement: block(new Ast.BreakStatement({}))
    })
    expect([print(node), print(assignment)]).toEqual([
      `for (let x = ("key" in a);;) {\n  break;\n}`,
      `for ((y = "key" in a);;) {\n  break;\n}`
    ])
    expect(parses([node, assignment])).toEqual([])
  })

  it("breaks a long non-block body onto the next line", ({ expect }) => {
    const long = log(binary(ident("someRatherLongName"), "+", ident("anotherRatherLongName")))
    expect(print(new Ast.WhileStatement({ expression: ident("someCondition"), statement: long }), 60)).toBe(
      "while (someCondition)\n  console.log(someRatherLongName + anotherRatherLongName);"
    )
  })

  it("puts each of several declarators on its own line once one has a value", ({ expect }) => {
    const node = new Ast.VariableStatement({
      declarationList: list(
        "let",
        ...Array.map(
          Array.range(1, 4),
          (index) => new Ast.VariableDeclaration({ name: id(`someVariable${index}`), initializer: num(index) })
        )
      )
    })
    expect(print(node)).toMatchSnapshot()
  })
})
