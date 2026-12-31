import { describe, it, expect, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Identifier from "@thomasfosterau/effect-codegen-swift/Identifier"
import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { expectParses } from "./utils/swiftc.ts"

const text = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (id) => id.text, onFailure: (error) => error.message })

const keywords = Array.filter(Array.fromIterable(Identifier.keywords), (name) => name !== "_")

const decode = (id: Result.Result<CoreIdentifier.Identifier, CoreIdentifier.InvalidIdentifier>) =>
  Result.flatMap(id, Schema.decodeUnknownResult(Identifier.SwiftIdentifier)).pipe(Result.isSuccess)

describe("Swift identifiers", () => {
  it("prints plain names as given", () => {
    expect(text("value")).toBe("value")
    expect(text("_private")).toBe("_private")
    expect(text("café")).toBe("café")
    expect(text("get")).toBe("get")
  })

  it("escapes every keyword with backticks", () => {
    expect(text("default")).toBe("`default`")
    expect(text("Self")).toBe("`Self`")
    expect(Array.every(keywords, (name) => text(name) === `\`${name}\``)).toBe(true)
  })

  it("refuses the wildcard and names with invalid characters", () => {
    expect(text("_")).toBe('"_" is not a valid Swift identifier: it is a reserved word and can\'t be escaped')
    expect(text("")).toContain("is empty")
    expect(text("1st")).toContain("starts with a character not allowed first at index 0")
    expect(text("a-b")).toContain("contains a character not allowed at index 1")
    expect(text("hello world")).toContain("contains a character not allowed at index 5")
  })

  it("refuses an identifier made for another language", () => {
    const kotlin = CoreIdentifier.make({ ...Identifier.rules, language: "Kotlin", reserved: HashSet.empty() }, "value")
    expect(decode(Identifier.make("value"))).toBe(true)
    expect(decode(kotlin)).toBe(false)
  })
})

layer(NodeServices.layer)("Swift identifiers under swiftc", (swiftc) => {
  swiftc.effect("parses every escaped keyword as a name", () =>
    expectParses(Array.map(keywords, (name, index) => `let ${text(name)} = ${index}`).join("\n"))
  )
})
