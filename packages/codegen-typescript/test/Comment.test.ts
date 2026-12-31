import { describe, it } from "@effect/vitest"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Comment from "@thomasfosterau/effect-codegen-typescript/Comment"
import * as Array from "effect/Array"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (comment: Trivia.Comment): string => Printer.print(Comment.print(comment))

describe("Comment", () => {
  const comments: ReadonlyArray<Trivia.Comment> = [
    new Trivia.LineComment({ text: "line" }),
    new Trivia.LineComment({ text: "" }),
    new Trivia.LineComment({ text: "split\u2028at a separator" }),
    new Trivia.BlockComment({ text: " block " }),
    new Trivia.BlockComment({ text: " closes */ early " }),
    new Trivia.BlockComment({ text: "\n * spans\n * lines\n " }),
    new Trivia.DocComment({ text: "One line." }),
    new Trivia.DocComment({ text: "Summary.\n\n@param a - the */ value\n@returns nothing" })
  ]

  it("prints each kind of comment", ({ expect }) => {
    expect(Array.map(comments, print)).toMatchSnapshot()
  })

  it("prints comments that the parser reads as comments only", ({ expect }) => {
    const source = Array.map(
      comments,
      (comment) => `${print(comment)}\nexport const a${comments.indexOf(comment)} = 1`
    ).join("\n")
    expect(TypeScriptSyntax.errors({ "comments.ts": source })).toEqual([])
  })

  it("wraps a node in its leading and trailing comments", ({ expect }) => {
    const node = {
      trivia: new Trivia.Trivia({
        leading: [new Trivia.DocComment({ text: "Docs." })],
        trailing: [new Trivia.BlockComment({ text: " inline " }), new Trivia.LineComment({ text: "to the end" })]
      })
    }
    const doc = Doc.concat(
      Comment.withTrivia(Doc.text("const a = 1"), node),
      Doc.text(";"),
      Doc.hardline,
      Doc.text("next")
    )
    expect(Printer.print(doc)).toBe("/** Docs. */\nconst a = 1 /* inline */; // to the end\nnext")
    expect(Printer.print(Comment.withTrivia(Doc.text("x"), {}))).toBe("x")
  })
})
