import { describe, expect, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Comment from "@thomasfosterau/effect-codegen-kotlin/Comment"
import * as Array from "effect/Array"
import * as KotlinSyntax from "./utils/KotlinSyntax.ts"

const line = (text: string) => new Trivia.LineComment({ text })
const block = (text: string) => new Trivia.BlockComment({ text })
const kdoc = (text: string) => new Trivia.DocComment({ text })

const trivia = (leading: ReadonlyArray<Trivia.Comment>, trailing: ReadonlyArray<Trivia.Comment>) =>
  new Trivia.Trivia({ leading, trailing })

const print = (comment: Trivia.Comment) => Printer.print(Comment.print(comment))

const comments: ReadonlyArray<Trivia.Comment> = [
  line("a line comment"),
  line(""),
  line("closes */ and opens /*"),
  block(" a block "),
  block(" nested /* inner */ comments "),
  block(" spans\n lines "),
  block(" closes */ early "),
  block(" opens /* and never closes\nsecond line"),
  kdoc("Returns the value."),
  kdoc("Summary.\n\n@param x the input, which is */ awkward\n@return /* the output"),
  kdoc("")
]

describe("Comment.print", () => {
  it("prints line, block and KDoc comments", () => {
    expect(Array.map(comments, print)).toEqual([
      "// a line comment",
      "//",
      "// closes */ and opens /*",
      "/* a block */",
      "/* nested /* inner */ comments */",
      "/* spans\n lines */",
      "//  closes */ early",
      "//  opens /* and never closes\n// second line",
      "/** Returns the value. */",
      "/**\n * Summary.\n *\n * @param x the input, which is *&#47; awkward\n * @return &#47;* the output\n */",
      "/**  */"
    ])
  })
})

describe("Comment.withTrivia", () => {
  it("leaves a node without trivia as it is", () => {
    expect(Comment.withTrivia(Doc.text("x"), {})).toEqual(Doc.text("x"))
  })

  it("prints leading comments on their own lines at the node's indentation", () => {
    const doc = Doc.concat(
      Doc.text("class A {"),
      Doc.indent(
        Doc.concat(
          Doc.hardline,
          Comment.withTrivia(Doc.text("val x = 1"), { trivia: trivia([kdoc("One.\nTwo."), line("note")], []) })
        )
      ),
      Doc.hardline,
      Doc.text("}")
    )
    expect(Printer.print(doc)).toBe("class A {\n  /**\n   * One.\n   * Two.\n   */\n  // note\n  val x = 1\n}")
  })

  it("keeps a trailing block comment inline", () => {
    const doc = Doc.concat(Comment.withTrivia(Doc.text("f(x"), { trivia: trivia([], [block(" why ")]) }), Doc.text(")"))
    expect(Printer.print(doc)).toBe("f(x /* why */)")
  })

  it("moves a trailing line comment past what follows on the line and breaks the group", () => {
    const args = Doc.group(
      Doc.concat(
        Doc.text("f("),
        Doc.indent(
          Doc.concat(
            Doc.softline,
            Comment.withTrivia(Doc.text("a"), { trivia: trivia([], [line("first")]) }),
            Doc.text(","),
            Doc.line,
            Doc.text("b")
          )
        ),
        Doc.softline,
        Doc.text(")")
      )
    )
    expect(Printer.print(args)).toBe("f(\n  a, // first\n  b\n)")
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "prints comments Kotlin parses",
    (ctx) => {
      const source = Array.map(comments, (comment, index) =>
        Printer.print(Comment.withTrivia(Doc.text(`val v${index} = 0`), { trivia: trivia([comment], [comment]) }))
      ).join("\n")
      return KotlinSyntax.check(ctx, { "comments.kt": `${source}\n` })
    },
    KotlinSyntax.timeout
  )
})
