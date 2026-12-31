import { describe, expect, it } from "@effect/vitest"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { id } from "./support/build.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const isPathKeyword = Schema.is(Ast.PathKeyword)
const segment = (name: string) => new Ast.PathSegment({ ident: isPathKeyword(name) ? name : id(name) })
const path = (names: Array.NonEmptyReadonlyArray<string>, leadingColon = false) =>
  new Ast.Path({ leadingColon, segments: Array.map(names, segment) })

const commented = (doc: Doc.Doc, leading: ReadonlyArray<Trivia.Comment>, trailing: ReadonlyArray<Trivia.Comment>) =>
  Printer.print(RustPrinter.withTrivia(doc, { trivia: new Trivia.Trivia({ leading, trailing }) }))

const line = (text: string) => new Trivia.LineComment({ text })
const block = (text: string) => new Trivia.BlockComment({ text })
const docComment = (text: string) => new Trivia.DocComment({ text })

describe("Printer names", () => {
  it("prints paths, with keywords where a path may start", () => {
    const paths = [
      path(["std", "collections", "HashMap"]),
      path(["core", "mem"], true),
      path(["crate", "type", "match"]),
      path(["super", "super", "Foo"]),
      path(["Self", "new"])
    ]
    expect(Array.map(paths, (part) => Printer.print(RustPrinter.path(part)))).toEqual([
      "std::collections::HashMap",
      "::core::mem",
      "crate::r#type::r#match",
      "super::super::Foo",
      "Self::new"
    ])
  })

  it("prints lifetimes", () => {
    const lifetimes = [id("a"), id("fn"), "static", "_"] as const
    expect(Array.map(lifetimes, (ident) => Printer.print(RustPrinter.lifetime(new Ast.Lifetime({ ident }))))).toEqual([
      "'a",
      "'r#fn",
      "'static",
      "'_"
    ])
  })
})

describe("Printer.withTrivia", () => {
  const item = Doc.text("struct Unit;")

  it("prints leading comments above the node, a line each", (ctx) => {
    ctx.expect(commented(item, [docComment("A unit.\n\nNothing more."), line("plain"), block("a\nblock")], []))
      .toMatchInlineSnapshot(`
        "/// A unit.
        ///
        /// Nothing more.
        // plain
        /* a
        block */
        struct Unit;"
      `)
  })

  it("prints trailing comments after the node on its line", () => {
    expect(commented(item, [], [block("inline")])).toBe("struct Unit; /* inline */")
    expect(commented(Doc.concat(item, Doc.hardline, Doc.text("struct Next;")), [], [line("end")])).toBe(
      "struct Unit;\nstruct Next; // end"
    )
  })

  it("moves a trailing line comment past the rest of the line", () => {
    const trivia = new Trivia.Trivia({ leading: [], trailing: [line("first")] })
    const doc = Doc.concat(
      RustPrinter.withTrivia(Doc.text("a,"), { trivia }),
      Doc.text(" b"),
      Doc.hardline,
      Doc.text("c")
    )
    expect(Printer.print(doc)).toBe("a, b // first\nc")
  })

  it("never prints a trailing doc comment, which would document the next item", () => {
    expect(commented(item, [], [docComment("about Unit")])).toBe("struct Unit; /* about Unit */")
    expect(commented(item, [], [docComment("two\nlines")])).toBe("struct Unit; // two lines")
  })

  it("prints block comments whose delimiters don't balance as line comments", (ctx) => {
    ctx.expect(commented(item, [block("a /* nested */ b"), block("closes */ early"), block("opens /* only")], []))
      .toMatchInlineSnapshot(`
        "/* a /* nested */ b */
        // closes */ early
        // opens /* only
        struct Unit;"
      `)
  })
})

describeRust("comment syntax", () => {
  it("prints comments rustc parses", async () => {
    const texts = ["", "plain", "*/", "/*", "/* balanced */", "/", "!", "*", "**", "/// not doc", "a\nb"]
    const comments = Array.flatMap(texts, (text) => [
      ...(text.includes("\n") ? [] : [line(text)]),
      block(text),
      docComment(text)
    ])
    const items = Array.map(comments, (comment, index) =>
      Printer.print(
        RustPrinter.withTrivia(Doc.text(`struct S${index};`), {
          trivia: new Trivia.Trivia({ leading: [comment], trailing: [comment] })
        })
      )
    )
    expect(await parseErrors(items.join("\n"))).toEqual(Option.none())
  })
})
