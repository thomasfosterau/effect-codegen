import { describe, expect, it } from "@effect/vitest"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

describe("Trivia", () => {
  it("refuses a line break in a line comment", () => {
    const decoded = Schema.decodeUnknownResult(Trivia.LineComment)({ _tag: "LineComment", text: "one\ntwo" })
    expect(Result.isFailure(decoded) && decoded.failure.message).toContain("a line comment can't contain a line break")
    expect(() => new Trivia.LineComment({ text: "one\ntwo" })).toThrow("Schema validation failed")
  })

  it("splits comment text on any line ending", () => {
    expect(Trivia.lines(new Trivia.DocComment({ text: "Adds.\r\n\nReturns a sum.\rDone" }))).toEqual([
      "Adds.",
      "",
      "Returns a sum.",
      "Done"
    ])
    expect(Trivia.lines(new Trivia.LineComment({ text: "" }))).toEqual([""])
  })
})
