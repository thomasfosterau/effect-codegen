import { assert, describe, expect, it } from "@effect/vitest"
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ident from "@thomasfosterau/effect-codegen-rust/Ident"
import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Build from "./support/build.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const text = (name: string) =>
  Result.match(Ident.make(name), { onSuccess: (id) => id.text, onFailure: (error) => error.reason })

const errors = async (source: string) => Option.getOrElse(await parseErrors(source), () => "")

const keywords = [...Ident.strictKeywords, ...Ident.reservedKeywords]
const escapable = Array.filter(keywords, (keyword) => !Ident.unescapable.includes(keyword))

describe("Ident.make", () => {
  it("keeps plain and Unicode names as they are", () => {
    expect(Array.map(["foo", "_bar", "Baz9", "日本", "café", "union", "macro_rules", "raw", "safe"], text)).toEqual([
      "foo",
      "_bar",
      "Baz9",
      "日本",
      "café",
      "union",
      "macro_rules",
      "raw",
      "safe"
    ])
  })

  it("writes every keyword that can be raw as a raw identifier", () => {
    expect(Array.map(escapable, text)).toEqual(Array.map(escapable, (keyword) => `r#${keyword}`))
  })

  it("refuses the keywords that can't be raw identifiers, and a lone underscore", () => {
    expect(Array.map(["self", "Self", "super", "crate", "_"], text)).toEqual(Array.makeBy(5, () => "reserved"))
  })

  it("refuses names Rust can't write at all", () => {
    expect(Array.map(["", "1st", "a-b", "a b", "r#type", "💥"], text)).toEqual([
      "empty",
      "invalidStart",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidStart"
    ])
  })

  it("accepts only Rust identifiers in Rust nodes", () => {
    const kotlin: Identifier.Rules = { ...Ident.rules, language: "Kotlin", reserved: HashSet.empty() }
    const decode = Schema.decodeResult(Ident.Ident)
    const kotlinA = Result.match(Identifier.make(kotlin, "a"), {
      onSuccess: (identifier) => identifier,
      onFailure: (error) => assert.fail(error.message)
    })
    expect(Result.isSuccess(decode(Build.id("a")))).toBe(true)
    expect(Result.isFailure(decode(kotlinA))).toBe(true)
  })
})

describeRust("Ident syntax", () => {
  it("prints identifiers rustc parses as bindings", async () => {
    const names = [...keywords, "foo", "日本", "union", "macro_rules", "raw", "safe"]
    const source = Array.flatMap(names, (name) =>
      Result.match(Ident.make(name), {
        onSuccess: (id) => [`fn _f() { let ${id.text} = 0; }`],
        onFailure: () => []
      })
    ).join("\n")
    expect(await parseErrors(source)).toEqual(Option.none())
  })

  it("shows the parser rejects what make refuses", async () => {
    expect(await errors("fn _f() { let r#self = 0; }")).toContain("cannot be a raw identifier")
    expect(await errors("fn _f() { let gen = 0; }")).toContain("reserved keyword")
  })
})
