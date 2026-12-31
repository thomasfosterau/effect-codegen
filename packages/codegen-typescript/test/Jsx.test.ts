import { describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { arrow, binary, call, dot, id, ident, name, num, ref, ret, str, string } from "./utils/Build.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (node: Ast.Expression, width = 80): string => Printer.print(TypeScriptPrinter.expression(node), { width })

const printStatement = (node: Ast.Statement, width = 80): string =>
  Printer.print(TypeScriptPrinter.statement(node), { width })

const parses = (sources: ReadonlyArray<string>): ReadonlyArray<string> =>
  TypeScriptSyntax.errors({ "elements.tsx": Array.map(sources, (source) => `(${source});`).join("\n") })

const tag = (text: string): Ast.JsxIdentifier => new Ast.JsxIdentifier({ name: text })

const element = (
  tagName: Ast.JsxTagName,
  attributes: ReadonlyArray<Ast.JsxAttribute | Ast.JsxSpreadAttribute>,
  ...children: ReadonlyArray<Ast.JsxChild>
): Ast.JsxElement => new Ast.JsxElement({ tagName, attributes, children })

const text = (value: string): Ast.JsxText => new Ast.JsxText({ text: value })
const braced = (expression: Ast.Expression): Ast.JsxExpression => new Ast.JsxExpression({ expression })
const attribute = (key: string, initializer?: Ast.JsxAttribute["initializer"]): Ast.JsxAttribute =>
  initializer === undefined
    ? new Ast.JsxAttribute({ name: tag(key) })
    : new Ast.JsxAttribute({ name: tag(key), initializer })

const everyJsx: ReadonlyArray<Ast.Expression> = [
  element(tag("br"), []),
  element(tag("my-element"), [attribute("data-id", str("1"))]),
  element(new Ast.JsxNamespacedName({ namespace: "svg", name: "rect" }), [
    new Ast.JsxAttribute({
      name: new Ast.JsxNamespacedName({ namespace: "xlink", name: "href" }),
      initializer: str("#a")
    })
  ]),
  element([id("Menu"), name("Item")], []),
  new Ast.JsxElement({ tagName: [id("List")], typeArguments: [string], attributes: [], children: [] }),
  element(tag("input"), [
    attribute("disabled"),
    attribute("value", braced(ident("value"))),
    attribute("title", str('say "hi" & go')),
    new Ast.JsxSpreadAttribute({ expression: ident("rest") })
  ]),
  element(tag("p"), [], text("Hello, "), braced(ident("name")), text("!")),
  element(tag("p"), [], new Ast.JsxExpression({})),
  new Ast.JsxFragment({ children: [element(tag("a"), []), element(tag("b"), [])] }),
  new Ast.JsxFragment({ children: [] })
]

describe("jsx", () => {
  it("prints every JSX node", ({ expect }) => {
    expect(Array.map(everyJsx, (node) => print(node))).toMatchSnapshot()
  })

  it("parses every JSX node as TSX", ({ expect }) => {
    expect(parses(Array.map(everyJsx, (node) => print(node)))).toEqual([])
  })

  it("refuses names and attributes JSX can't write", ({ expect }) => {
    expect(() => tag("a b")).toThrow()
    expect(() => tag("1a")).toThrow()
    expect(() => attribute("a", str(`"'`))).toThrow()
    expect(() => attribute("a", new Ast.JsxExpression({}))).toThrow()
  })
})

describe("text", () => {
  const table = [
    "plain words",
    " leading and trailing ",
    "two  spaces",
    "tab\there",
    "line\nbreak",
    "\n",
    "{braces} <angles> & &amp; &lt;",
    "non\u00a0breaking \u00a0edge\u00a0",
    "a very long run of words that will certainly not fit on one line of forty columns"
  ]

  it.for(table)("round-trips %j", (value, { expect }) => {
    // A sibling element makes the parent break, so the text is laid out
    // across lines.
    const node = element(tag("p"), [], text(value), element(tag("br"), []), text(value))
    expect(Array.map([20, 40, 80], (width) => TypeScriptSyntax.jsxChildText(print(node, width)))).toEqual(
      Array.replicate(Option.some(`${value}<>${value}`), 3)
    )
  })

  it.prop(
    "round-trips any text",
    [Schema.String, Schema.String],
    ([before, after]) => {
      const node = element(tag("p"), [], text(before), braced(ident("x")), text(after))
      return Array.every([20, 80], (width) =>
        Option.contains(TypeScriptSyntax.jsxChildText(print(node, width)), `${before}<>${after}`)
      )
    },
    { arbitrary: { runs: 300 } }
  )
})

describe("layout", () => {
  it("puts child elements on their own lines and wraps multi-line JSX in parentheses", ({ expect }) => {
    const node = ret(
      element(
        tag("ul"),
        [attribute("className", str("list"))],
        element(tag("li"), [], text("One")),
        element(tag("li"), [], text("Two"))
      )
    )
    expect(printStatement(node)).toBe(
      'return (\n  <ul className="list">\n    <li>One</li>\n    <li>Two</li>\n  </ul>\n);'
    )
  })

  it("breaks long attribute lists one per line", ({ expect }) => {
    const node = element(
      [id("Button")],
      [
        attribute("variant", str("primary")),
        attribute("onClick", braced(arrow([], call(ident("save"))))),
        attribute("disabled", braced(binary(ident("isSaving"), "||", ident("isInvalid"))))
      ],
      text("Save")
    )
    expect(print(node, 60)).toMatchSnapshot()
    expect(print(element([id("Button")], node.attributes), 60)).toMatchSnapshot()
  })

  it("fills text and keeps spaces at line breaks", ({ expect }) => {
    const node = element(
      tag("p"),
      [],
      text("Some text before a "),
      element(tag("strong"), [], text("bold")),
      text(" word and more text after it, long enough to wrap.")
    )
    const printed = print(node, 40)
    expect(printed).toMatchSnapshot()
    expect(TypeScriptSyntax.jsxChildText(printed)).toEqual(
      Option.some("Some text before a <> word and more text after it, long enough to wrap.")
    )
  })

  it("keeps an arrow's JSX body on the arrow's line", ({ expect }) => {
    const node = arrow([], element(tag("div"), [], element(tag("span"), [], braced(dot(ident("props"), "label")))))
    expect(print(node)).toBe("() => (\n  <div>\n    <span>{props.label}</span>\n  </div>\n)")
  })

  it("parses broken layouts", ({ expect }) => {
    const node = element(tag("div"), [attribute("id", str("x"))], element(tag("span"), [], text("a"), braced(num(1))))
    expect(parses([print(node, 10)])).toEqual([])
  })
})

describe("files", { concurrent: false }, () => {
  it(
    "type-checks a TSX component",
    ({ expect }) => {
      const props = ref("Props")
      const source = [
        "declare global { namespace JSX { interface IntrinsicElements { [name: string]: unknown } type Element = unknown } }",
        "interface Props { readonly label: string }",
        Printer.print(
          TypeScriptPrinter.statement(
            new Ast.FunctionDeclaration({
              modifiers: ["export"],
              name: id("Label"),
              parameters: [new Ast.Parameter({ name: id("props"), type: props })],
              body: new Ast.Block({
                statements: [ret(element(tag("span"), [], braced(dot(ident("props"), "label"))))]
              })
            })
          )
        )
      ].join("\n")
      expect(TypeScriptSyntax.checkErrors({ "label.tsx": source })).toEqual([])
    },
    TypeScriptSyntax.checkTimeout
  )
})
