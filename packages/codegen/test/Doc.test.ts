import { describe, expect, it } from "@effect/vitest"
import { Doc } from "@thomasfosterau/effect-codegen"
import * as Equal from "effect/Equal"
import { pipe } from "effect/Function"
import * as Hash from "effect/Hash"

const firstDoc = Doc.text("a")
const secondDoc = Doc.text("b")
const thirdDoc = Doc.text("c")

const call = Doc.group(Doc.concat(Doc.text("f("), Doc.indent(Doc.concat(Doc.softline, firstDoc)), Doc.text(")")))

describe("Doc", () => {
  describe("structural equality", () => {
    it("equates and hashes docs built separately from equal parts", () => {
      const copy = Doc.group(Doc.concat(Doc.text("f("), Doc.indent(Doc.concat(Doc.softline, firstDoc)), Doc.text(")")))
      expect(copy).not.toBe(call)
      expect(Equal.equals(copy, call)).toBe(true)
      expect(Hash.hash(copy)).toBe(Hash.hash(call))
    })

    it("distinguishes docs that differ in content or shape", () => {
      expect(Equal.equals(firstDoc, secondDoc)).toBe(false)
      expect(Equal.equals(Doc.line, Doc.softline)).toBe(false)
      expect(Equal.equals(Doc.indent(firstDoc), Doc.align(firstDoc))).toBe(false)
      expect(Equal.equals(Doc.group(firstDoc), Doc.group(firstDoc, { shouldBreak: true }))).toBe(false)
    })

    it("tells group ids apart even with the same description", () => {
      const groupIdSymbol = Doc.groupId("x")
      expect(Doc.group(firstDoc, { id: groupIdSymbol })).toSatisfy(
        Equal.equals(Doc.group(firstDoc, { id: groupIdSymbol }))
      )
      expect(
        Equal.equals(Doc.group(firstDoc, { id: groupIdSymbol }), Doc.group(firstDoc, { id: Doc.groupId("x") }))
      ).toBe(false)
    })

    it("recognises docs", () => {
      expect(Doc.isDoc(firstDoc)).toBe(true)
      expect(Doc.isDoc({ _tag: "Text", text: "a" })).toBe(false)
    })
  })

  describe("concat", () => {
    it("has empty as its identity", () => {
      expect(Doc.concat(firstDoc, Doc.empty)).toSatisfy(Equal.equals(firstDoc))
      expect(Doc.concat(Doc.empty, firstDoc)).toSatisfy(Equal.equals(firstDoc))
      expect(Doc.concat()).toSatisfy(Equal.equals(Doc.empty))
      expect(Doc.text("")).toSatisfy(Equal.equals(Doc.empty))
    })

    it("is associative", () => {
      expect(Doc.concat(Doc.concat(firstDoc, secondDoc), thirdDoc)).toSatisfy(
        Equal.equals(Doc.concat(firstDoc, Doc.concat(secondDoc, thirdDoc)))
      )
      expect(Doc.concat(Doc.concat(firstDoc, secondDoc), thirdDoc)).toSatisfy(
        Equal.equals(Doc.concat(firstDoc, secondDoc, thirdDoc))
      )
    })

    it("appends and prepends in both call styles", () => {
      expect(Doc.append(firstDoc, secondDoc)).toSatisfy(Equal.equals(Doc.concat(firstDoc, secondDoc)))
      expect(pipe(firstDoc, Doc.append(secondDoc))).toSatisfy(Equal.equals(Doc.concat(firstDoc, secondDoc)))
      expect(firstDoc.pipe(Doc.prepend(secondDoc))).toSatisfy(Equal.equals(Doc.concat(secondDoc, firstDoc)))
    })
  })

  describe("indentation", () => {
    it("drops indentation around empty", () => {
      expect(Doc.indent(Doc.empty)).toSatisfy(Equal.equals(Doc.empty))
      expect(Doc.align(Doc.empty)).toSatisfy(Equal.equals(Doc.empty))
      expect(Doc.nest(Doc.empty, 2)).toSatisfy(Equal.equals(Doc.empty))
      expect(Doc.lineSuffix(Doc.empty)).toSatisfy(Equal.equals(Doc.empty))
    })

    it("adds nested nests and drops a zero nest", () => {
      expect(Doc.nest(Doc.nest(firstDoc, 2), 3)).toSatisfy(Equal.equals(Doc.nest(firstDoc, 5)))
      expect(Doc.nest(firstDoc, 0)).toSatisfy(Equal.equals(firstDoc))
      expect(Doc.nest(Doc.nest(firstDoc, 2), -2)).toSatisfy(Equal.equals(firstDoc))
      expect(pipe(firstDoc, Doc.nest(2))).toSatisfy(Equal.equals(Doc.nest(firstDoc, 2)))
    })
  })

  describe("group", () => {
    it("takes options in both call styles", () => {
      const id = Doc.groupId("g")
      expect(pipe(firstDoc, Doc.group())).toSatisfy(Equal.equals(Doc.group(firstDoc)))
      expect(firstDoc.pipe(Doc.group)).toSatisfy(Equal.equals(Doc.group(firstDoc)))
      expect(pipe(firstDoc, Doc.group({ id, shouldBreak: true }))).toSatisfy(
        Equal.equals(Doc.group(firstDoc, { shouldBreak: true, id }))
      )
    })
  })

  describe("ifBreak", () => {
    it("collapses equal alternatives unless it tests another group", () => {
      expect(Doc.ifBreak(firstDoc, firstDoc)).toSatisfy(Equal.equals(firstDoc))
      expect(Doc.ifBreak(firstDoc, firstDoc, { groupId: Doc.groupId("g") })._tag).toBe("IfBreak")
    })

    it("defaults the flat alternative to empty", () => {
      expect(Doc.ifBreak(Doc.text(","))).toSatisfy(Equal.equals(Doc.ifBreak(Doc.text(","), Doc.empty)))
    })
  })

  describe("lists", () => {
    it("joins in both call styles", () => {
      const sep = Doc.concat(Doc.text(","), Doc.line)
      expect(Doc.join([firstDoc, secondDoc], sep)).toSatisfy(Equal.equals(Doc.concat(firstDoc, sep, secondDoc)))
      expect(pipe([firstDoc, secondDoc], Doc.join(sep))).toSatisfy(Equal.equals(Doc.concat(firstDoc, sep, secondDoc)))
      expect(Doc.join([], sep)).toSatisfy(Equal.equals(Doc.empty))
    })

    it("surrounds without adding layout", () => {
      expect(Doc.surround(firstDoc, Doc.text("("), Doc.text(")"))).toSatisfy(
        Equal.equals(Doc.concat(Doc.text("("), firstDoc, Doc.text(")")))
      )
      expect(pipe(firstDoc, Doc.surround(secondDoc, thirdDoc))).toSatisfy(
        Equal.equals(Doc.concat(secondDoc, firstDoc, thirdDoc))
      )
    })

    it("encloses in a breakable group, or just the brackets when empty", () => {
      const open = Doc.text("[")
      const close = Doc.text("]")
      expect(Doc.enclose(firstDoc, open, close)).toSatisfy(
        Equal.equals(Doc.group(Doc.concat(open, Doc.indent(Doc.concat(Doc.softline, firstDoc)), Doc.softline, close)))
      )
      expect(pipe(Doc.empty, Doc.enclose(open, close))).toSatisfy(Equal.equals(Doc.text("[").pipe(Doc.append(close))))
    })
  })

  it("snapshots as plain data", () => {
    const id = Doc.groupId("args")
    const doc = Doc.enclose(
      Doc.join([firstDoc, Doc.lineSuffix(Doc.text(" // b"))], Doc.concat(Doc.text(","), Doc.line)),
      Doc.text("("),
      Doc.concat(Doc.ifBreak(Doc.text(","), Doc.empty, { groupId: id }), Doc.text(")"))
    )
    expect(doc).toMatchSnapshot("call with a trailing comment")
    expect(Doc.concat(Doc.hardline, Doc.breakParent, Doc.nest(Doc.align(firstDoc), 2))).toMatchSnapshot(
      "hard breaks and indentation"
    )
  })
})
