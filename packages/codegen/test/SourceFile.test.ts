import { describe, expect, it } from "@effect/vitest"
import { Doc, SourceFile } from "@thomasfosterau/effect-codegen"
import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"

const file = (path: string, ...lines: ReadonlyArray<string>) =>
  SourceFile.make({ path, content: Doc.join(Array.map(lines, Doc.text), Doc.hardline) })

describe("SourceFile", () => {
  it("ends the printed file with a newline", () => {
    expect(SourceFile.print(file("a.txt", "one", "two"))).toBe("one\ntwo\n")
  })

  it("prints the header and a blank line above the content", () => {
    const sourceFile = SourceFile.make({
      path: "a.ts",
      header: Doc.text("// Generated. Do not edit."),
      content: Doc.text("export {}")
    })
    expect(sourceFile.header).toEqual(Option.some(Doc.text("// Generated. Do not edit.")))
    expect(SourceFile.print(sourceFile)).toBe("// Generated. Do not edit.\n\nexport {}\n")
  })

  it("passes printer options through, and can leave the final newline off", () => {
    expect(SourceFile.print(file("a.txt", "x"), { lineEnding: "\r\n", finalNewline: false })).toBe("x")
    expect(pipe(file("a.txt", "x", "y"), SourceFile.print({ lineEnding: "\r\n" }))).toBe("x\r\ny\r\n")
  })
})
