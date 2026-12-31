// The node convention from the package README, exercised on a small expression language.
import { describe, expect, it } from "@effect/vitest"
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as HashMap from "effect/HashMap"
import * as HashSet from "effect/HashSet"
import * as Match from "effect/Match"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

class Name extends Schema.TaggedClass<Name, { readonly Name: unique symbol }>()("Name", {
  id: Identifier.Identifier
}) {}

class Lit extends Schema.TaggedClass<Lit, { readonly Lit: unique symbol }>()("Lit", {
  value: Schema.Union([Literal.IntegerLiteral, Literal.StringLiteral])
}) {}

class Binary extends Schema.TaggedClass<Binary, { readonly Binary: unique symbol }>()("Binary", {
  op: Schema.Literals(["+", "-", "*", "**"]),
  left: Schema.suspend((): Schema.Schema<Expr> => Expr),
  right: Schema.suspend((): Schema.Schema<Expr> => Expr)
}) {}

// Recursive unions need their type spelt out, since it can't be inferred from itself.
type Expr = Name | Lit | Binary
const Expr: Schema.Schema<Expr> = Schema.Union([Name, Lit, Binary])

class Let extends Schema.TaggedClass<Let, { readonly Let: unique symbol }>()("Let", {
  name: Identifier.Identifier,
  value: Expr,
  ...Trivia.fields
}) {}

const rules: Identifier.Rules = {
  language: "Toy",
  start: Identifier.asciiStart,
  continue: Identifier.asciiContinue,
  reserved: HashSet.make("let"),
  escape: Identifier.prefix("r#")
}

const ops: Record<Binary["op"], Precedence.Operator> = {
  "+": Precedence.make(1, "left"),
  "-": Precedence.make(1, "left"),
  "*": Precedence.make(2, "left"),
  "**": Precedence.make(3, "right")
}

const escaper: Literal.Escaper = {
  quote: '"',
  escapes: HashMap.make(['"', '\\"'], ["\\", "\\\\"], ["\n", "\\n"]),
  unicode: Literal.bracedUnicode("\\u{", "}"),
  isPrintable: Literal.isPrintable
}

// Printers are total: every node that type-checks prints.
const printExpr = (expr: Expr): string =>
  Match.valueTags(expr, {
    Name: (node) => node.id.text,
    Lit: (node) =>
      Match.valueTags(node.value, {
        StringLiteral: (lit) => Literal.quote(escaper, lit.value),
        IntegerLiteral: (lit) => Literal.integerText(lit.value)
      }),
    Binary: (node) => `${operand(node, node.left, "left")} ${node.op} ${operand(node, node.right, "right")}`
  })

const operand = (parent: Binary, child: Expr, side: Precedence.Side): string => {
  const text = printExpr(child)
  return child instanceof Binary && Precedence.needsParens(ops[parent.op], ops[child.op], side) ? `(${text})` : text
}

const printLet = (node: Let): string => {
  const leading = (node.trivia?.leading ?? []).flatMap((comment) => Trivia.lines(comment).map((line) => `// ${line}\n`))
  return `${leading.join("")}let ${node.name.text} = ${printExpr(node.value)};`
}

const int = (value: bigint) => new Lit({ value: new Literal.IntegerLiteral({ value }) })
const str = (value: string) => new Lit({ value: new Literal.StringLiteral({ value }) })
const bin = (op: Binary["op"], left: Expr, right: Expr) => new Binary({ op, left, right })

describe("node convention", () => {
  it("builds and prints a tree, parenthesising only where grouping needs it", () => {
    const built = Result.gen(function* () {
      const firstName = new Name({ id: yield* Identifier.make(rules, "a") })
      const secondName = new Name({ id: yield* Identifier.make(rules, "b") })
      const thirdName = new Name({ id: yield* Identifier.make(rules, "c") })

      return new Let({
        name: yield* Identifier.make(rules, "let"),
        value: bin(
          "-",
          bin("-", firstName, bin("-", secondName, int(1n))),
          bin("*", bin("+", thirdName, str('x"y')), bin("**", bin("**", int(2n), int(3n)), int(4n)))
        ),
        trivia: new Trivia.Trivia({
          leading: [new Trivia.DocComment({ text: "Shadows a keyword.\nOn purpose." })],
          trailing: []
        })
      })
    })
    expect(Result.match(built, { onSuccess: printLet, onFailure: (error) => error.message })).toMatchInlineSnapshot(`
      "// Shadows a keyword.
      // On purpose.
      let r#let = a - (b - 1) - (c + "x\\"y") * (2 ** 3) ** 4;"
    `)
  })

  it("compares nodes structurally", () => {
    expect(bin("+", int(1n), int(2n))).toEqual(bin("+", int(1n), int(2n)))
    expect(bin("+", int(1n), int(2n))).not.toEqual(bin("+", int(2n), int(1n)))
  })
})
