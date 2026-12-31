import { describe, it, expect, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Printer from "@thomasfosterau/effect-codegen-swift/Printer"
import * as Array from "effect/Array"
import { expectParses } from "./utils/swiftc.ts"

const line = (text: string) => new Trivia.LineComment({ text })
const block = (text: string) => new Trivia.BlockComment({ text })
const doc = (text: string) => new Trivia.DocComment({ text })

const print = (comment: Trivia.Comment) => CorePrinter.print(Printer.comment(comment))

const withComments = CorePrinter.print(
  Doc.concat(
    Printer.withTrivia(
      {
        trivia: new Trivia.Trivia({
          leading: [doc("The answer."), block("see below")],
          trailing: [line("why not"), block("inline")]
        })
      },
      Doc.text("let answer = 42")
    ),
    Doc.hardline,
    Doc.text("let next = 43")
  )
)

describe("Swift comments", () => {
  it("prints each kind", () => {
    expect(
      Array.map(
        [
          line("a note"),
          line(""),
          doc("Adds two numbers.\n\n- Returns: their sum."),
          block("short"),
          block("two\nlines"),
          block("nested /* fine */ here")
        ],
        print
      )
    ).toMatchInlineSnapshot(`
      [
        "// a note",
        "//",
        "/// Adds two numbers.
      ///
      /// - Returns: their sum.",
        "/* short */",
        "/* two
      lines */",
        "/* nested /* fine */ here */",
      ]
    `)
  })

  it("prints an unbalanced block comment as line comments", () => {
    expect(Array.map([block("ends */ early"), block("opens /* forever"), block("*/ /*")], print))
      .toMatchInlineSnapshot(`
      [
        "// ends */ early",
        "// opens /* forever",
        "// */ /*",
      ]
    `)
  })

  it("prints leading and trailing comments around a node", () => {
    expect(withComments).toMatchInlineSnapshot(`
      "/// The answer.
      /* see below */
      let answer = 42 // why not /* inline */
      let next = 43"
    `)
  })
})

layer(NodeServices.layer)("Swift comments under swiftc", (swiftc) => {
  swiftc.effect("parses comments around a node", () => expectParses(withComments))

  swiftc.effect("parses every comment the printer writes", () => {
    const comments = [
      line("a note */"),
      doc("Doc with `code`.\n\n```swift\nlet x = 1\n```"),
      block("nested /* fine */ here"),
      block("ends */ early"),
      block("opens /* forever"),
      block("*/ /*"),
      block("a /*/ b")
    ]
    return expectParses(Array.map(comments, (comment, index) => `${print(comment)}\nlet x${index} = 1`).join("\n"))
  })
})
