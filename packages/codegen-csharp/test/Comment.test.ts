import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Comment from "@thomasfosterau/effect-codegen-csharp/Comment"
import * as Array from "effect/Array"
import * as Roslyn from "./utils/Roslyn.ts"

const line = (text: string) => new Trivia.LineComment({ text })
const block = (text: string) => new Trivia.BlockComment({ text })
const docComment = (text: string) => new Trivia.DocComment({ text })

const print = (comment: Trivia.Comment): string => Printer.print(Comment.print(comment))

const comments: ReadonlyArray<Trivia.Comment> = [
  line("a line comment"),
  line(""),
  block(" a block comment "),
  block(" nested /* openers are fine "),
  block(" ends */ early"),
  block("spans\nlines"),
  docComment("<summary>Adds two numbers.</summary>"),
  docComment('<summary>\nAdds <paramref name="a"/> and <paramref name="b"/>.\n\n</summary>')
]

// A field with the node's trivia, and a statement after it on the same line.
const annotated = (trivia: Trivia.Trivia): string =>
  Printer.print(
    Doc.concat(
      Doc.text("class C {"),
      Doc.indent(Doc.concat(Doc.hardline, Comment.withTrivia(Doc.text("int x"), { trivia }), Doc.text(";"))),
      Doc.hardline,
      Doc.text("}")
    )
  )

const trivia = new Trivia.Trivia({
  leading: [docComment("<summary>The x.</summary>"), line("leading")],
  trailing: [block(" inline "), line("to the end of the line")]
})

describe("Comment.print", () => {
  it("prints each kind of comment", ({ expect }) => {
    expect(Array.map(comments, print)).toMatchSnapshot()
  })

  it("keeps punctuation before a trailing line comment", ({ expect }) => {
    expect(annotated(trivia)).toBe(
      [
        "class C {",
        "  /// <summary>The x.</summary>",
        "  // leading",
        "  int x /* inline */; // to the end of the line",
        "}"
      ].join("\n")
    )
  })
})

layer(NodeServices.layer)("comments under Roslyn", (roslyn) => {
  roslyn.effect("parses every comment around code", (ctx) =>
    Roslyn.expectParses(
      ctx,
      [annotated(trivia), ...Array.map(comments, (comment, index) => `${print(comment)}\nclass C${index} {}`)].join(
        "\n"
      )
    )
  )
})
