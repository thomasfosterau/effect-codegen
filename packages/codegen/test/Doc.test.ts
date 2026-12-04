import { describe, expect, it } from "@effect/vitest"
import { Doc } from "@thomasfosterau/effect-codegen"
import * as Eq from "effect/Equal"
import { pipe } from "effect/Function"
import * as Hash from "effect/Hash"

const a = Doc.text("a")
const b = Doc.text("b")
const c = Doc.text("c")

const call = Doc.group(Doc.concat(Doc.text("f("), Doc.indent(Doc.concat(Doc.softline, a)), Doc.text(")")))

describe("Doc", () => {
  describe("structural equality", () => {
    it("equates and hashes docs built separately from equal parts", () => {
      const copy = Doc.group(Doc.concat(Doc.text("f("), Doc.indent(Doc.concat(Doc.softline, a)), Doc.text(")")))
      expect(copy).not.toBe(call)
      expect(Eq.equals(copy, call)).toBe(true)
      expect(Hash.hash(copy)).toBe(Hash.hash(call))
    })

    it("distinguishes docs that differ in content or shape", () => {
      expect(Eq.equals(a, b)).toBe(false)
      expect(Eq.equals(Doc.line, Doc.softline)).toBe(false)
      expect(Eq.equals(Doc.indent(a), Doc.align(a))).toBe(false)
      expect(Eq.equals(Doc.group(a), Doc.group(a, { shouldBreak: true }))).toBe(false)
    })

    it("tells group ids apart even with the same description", () => {
      const x = Doc.groupId("x")
      expect(Doc.group(a, { id: x })).toSatisfy(Eq.equals(Doc.group(a, { id: x })))
      expect(Eq.equals(Doc.group(a, { id: x }), Doc.group(a, { id: Doc.groupId("x") }))).toBe(false)
    })

    it("recognises docs", () => {
      expect(Doc.isDoc(a)).toBe(true)
      expect(Doc.isDoc({ _tag: "Text", text: "a" })).toBe(false)
    })
  })

  describe("concat", () => {
    it("has empty as its identity", () => {
      expect(Doc.concat(a, Doc.empty)).toSatisfy(Eq.equals(a))
      expect(Doc.concat(Doc.empty, a)).toSatisfy(Eq.equals(a))
      expect(Doc.concat()).toSatisfy(Eq.equals(Doc.empty))
      expect(Doc.text("")).toSatisfy(Eq.equals(Doc.empty))
    })

    it("is associative", () => {
      expect(Doc.concat(Doc.concat(a, b), c)).toSatisfy(Eq.equals(Doc.concat(a, Doc.concat(b, c))))
      expect(Doc.concat(Doc.concat(a, b), c)).toSatisfy(Eq.equals(Doc.concat(a, b, c)))
    })

    it("appends and prepends in both call styles", () => {
      expect(Doc.append(a, b)).toSatisfy(Eq.equals(Doc.concat(a, b)))
      expect(pipe(a, Doc.append(b))).toSatisfy(Eq.equals(Doc.concat(a, b)))
      expect(a.pipe(Doc.prepend(b))).toSatisfy(Eq.equals(Doc.concat(b, a)))
    })
  })

  describe("indentation", () => {
    it("drops indentation around empty", () => {
      expect(Doc.indent(Doc.empty)).toSatisfy(Eq.equals(Doc.empty))
      expect(Doc.align(Doc.empty)).toSatisfy(Eq.equals(Doc.empty))
      expect(Doc.nest(Doc.empty, 2)).toSatisfy(Eq.equals(Doc.empty))
      expect(Doc.lineSuffix(Doc.empty)).toSatisfy(Eq.equals(Doc.empty))
    })

    it("adds nested nests and drops a zero nest", () => {
      expect(Doc.nest(Doc.nest(a, 2), 3)).toSatisfy(Eq.equals(Doc.nest(a, 5)))
      expect(Doc.nest(a, 0)).toSatisfy(Eq.equals(a))
      expect(Doc.nest(Doc.nest(a, 2), -2)).toSatisfy(Eq.equals(a))
      expect(pipe(a, Doc.nest(2))).toSatisfy(Eq.equals(Doc.nest(a, 2)))
    })
  })

  describe("group", () => {
    it("takes options in both call styles", () => {
      const id = Doc.groupId("g")
      expect(pipe(a, Doc.group())).toSatisfy(Eq.equals(Doc.group(a)))
      expect(a.pipe(Doc.group)).toSatisfy(Eq.equals(Doc.group(a)))
      expect(pipe(a, Doc.group({ id, shouldBreak: true }))).toSatisfy(
        Eq.equals(Doc.group(a, { shouldBreak: true, id }))
      )
    })
  })

  describe("ifBreak", () => {
    it("collapses equal alternatives unless it tests another group", () => {
      expect(Doc.ifBreak(a, a)).toSatisfy(Eq.equals(a))
      expect(Doc.ifBreak(a, a, { groupId: Doc.groupId("g") })._tag).toBe("IfBreak")
    })

    it("defaults the flat alternative to empty", () => {
      expect(Doc.ifBreak(Doc.text(","))).toSatisfy(Eq.equals(Doc.ifBreak(Doc.text(","), Doc.empty)))
    })
  })

  describe("lists", () => {
    it("joins in both call styles", () => {
      const sep = Doc.concat(Doc.text(","), Doc.line)
      expect(Doc.join([a, b], sep)).toSatisfy(Eq.equals(Doc.concat(a, sep, b)))
      expect(pipe([a, b], Doc.join(sep))).toSatisfy(Eq.equals(Doc.concat(a, sep, b)))
      expect(Doc.join([], sep)).toSatisfy(Eq.equals(Doc.empty))
    })

    it("surrounds without adding layout", () => {
      expect(Doc.surround(a, Doc.text("("), Doc.text(")"))).toSatisfy(
        Eq.equals(Doc.concat(Doc.text("("), a, Doc.text(")")))
      )
      expect(pipe(a, Doc.surround(b, c))).toSatisfy(Eq.equals(Doc.concat(b, a, c)))
    })

    it("encloses in a breakable group, or just the brackets when empty", () => {
      const open = Doc.text("[")
      const close = Doc.text("]")
      expect(Doc.enclose(a, open, close)).toSatisfy(
        Eq.equals(Doc.group(Doc.concat(open, Doc.indent(Doc.concat(Doc.softline, a)), Doc.softline, close)))
      )
      expect(pipe(Doc.empty, Doc.enclose(open, close))).toSatisfy(Eq.equals(Doc.text("[").pipe(Doc.append(close))))
    })
  })

  it("snapshots as plain data", () => {
    const id = Doc.groupId("args")
    const doc = Doc.enclose(
      Doc.join([a, Doc.lineSuffix(Doc.text(" // b"))], Doc.concat(Doc.text(","), Doc.line)),
      Doc.text("("),
      Doc.concat(Doc.ifBreak(Doc.text(","), Doc.empty, { groupId: id }), Doc.text(")"))
    )
    expect(doc).toMatchSnapshot("call with a trailing comment")
    expect(Doc.concat(Doc.hardline, Doc.breakParent, Doc.nest(Doc.align(a), 2))).toMatchSnapshot(
      "hard breaks and indentation"
    )
  })
})
