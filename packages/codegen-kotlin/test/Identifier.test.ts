import { describe, expect, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
import * as Array from "effect/Array"
import * as Order from "effect/Order"
import * as Result from "effect/Result"
import * as KotlinSyntax from "./utils/KotlinSyntax.ts"

const text = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (id) => id.text, onFailure: (error) => error.reason })

const keywords = Array.sort(Array.fromIterable(Identifier.hardKeywords), Order.String)

// Names that must print as something Kotlin accepts as a declaration name.
const accepted = [
  "value",
  "naïve",
  "_private",
  "π",
  "Ⅻ",
  "x1",
  "data",
  "open",
  "field",
  "it",
  "my test",
  "2fast",
  "kebab-case",
  ...keywords
]

describe("Identifier.make", () => {
  it("accepts plain names and soft keywords as written", () => {
    expect(Array.map(["value", "naïve", "_private", "π", "x1", "data", "open", "field", "it"], text)).toEqual([
      "value",
      "naïve",
      "_private",
      "π",
      "x1",
      "data",
      "open",
      "field",
      "it"
    ])
  })

  it("backticks every hard keyword", () => {
    expect(Array.map(keywords, text)).toEqual(Array.map(keywords, (keyword) => `\`${keyword}\``))
  })

  it("is case-sensitive about keywords", () => {
    expect(text("Class")).toBe("Class")
  })

  it("backticks names with characters plain identifiers can't hold", () => {
    expect(Array.map(["my test", "2fast", "kebab-case", "a$b", "Ⅻ"], text)).toEqual([
      "`my test`",
      "`2fast`",
      "`kebab-case`",
      "`a$b`",
      "`Ⅻ`"
    ])
  })

  it("refuses names a backticked identifier can't hold", () => {
    expect(Array.map(["a.b", "a`b", "line\nbreak", "a;b", "List<T>", "a/b", "a\\b", "a:b", "a[0]"], text)).toEqual([
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter"
    ])
  })

  it("refuses empty names and names made only of underscores", () => {
    expect(Array.map(["", "_", "__", "___"], text)).toEqual(["empty", "reserved", "reserved", "reserved"])
    expect(text("_1")).toBe("_1")
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "prints names Kotlin parses",
    (ctx) => {
      const source = Array.map(accepted, (name, index) => `val ${text(name)} = ${index}`).join("\n")
      return KotlinSyntax.check(ctx, { "identifiers.kt": source })
    },
    KotlinSyntax.timeout
  )
})
