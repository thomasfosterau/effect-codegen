import { describe, expect, it } from "@effect/vitest"
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"

// Rules shaped like real languages, without core knowing about any of them.
const rustLike: Identifier.Rules = {
  language: "Rust",
  start: Identifier.unicodeStart,
  continue: Identifier.unicodeContinue,
  reserved: HashSet.make("fn", "match", "self", "Self", "crate", "_"),
  escape: Identifier.prefix("r#", { except: ["self", "Self", "crate", "_"] })
}

const kotlinLike: Identifier.Rules = {
  language: "Kotlin",
  start: Identifier.unicodeStart,
  continue: Identifier.unicodeContinue,
  reserved: HashSet.make("fun", "class"),
  escape: Identifier.wrap("`", "`", { allowsInvalid: (name) => !/[`\r\n.;:/\\[\]<>]/.test(name) })
}

const wgslLike: Identifier.Rules = {
  language: "WGSL",
  start: Identifier.asciiStart,
  continue: Identifier.asciiContinue,
  reserved: HashSet.make("fn", "var"),
  escape: Identifier.noEscape
}

const text = (rules: Identifier.Rules, name: string) => Result.map(Identifier.make(rules, name), (id) => id.text)
const failure = (rules: Identifier.Rules, name: string) =>
  Result.match(Identifier.make(rules, name), {
    onSuccess: (id) => `unexpected success: ${id.text}`,
    onFailure: (error) => ({ reason: error.reason, index: error.index, message: error.message })
  })

describe("Identifier.make", () => {
  it("accepts plain names as written", () => {
    expect(text(rustLike, "parse_expr")).toEqual(Result.succeed("parse_expr"))
    expect(text(rustLike, "naïve")).toEqual(Result.succeed("naïve"))
    expect(text(wgslLike, "_x1")).toEqual(Result.succeed("_x1"))
  })

  it("keeps the original name alongside the escaped text", () => {
    expect(Result.map(Identifier.make(rustLike, "match"), (id) => [id.language, id.name, id.text])).toEqual(
      Result.succeed(["Rust", "match", "r#match"])
    )
  })

  it("escapes reserved words with the language's strategy", () => {
    expect(text(rustLike, "fn")).toEqual(Result.succeed("r#fn"))
    expect(text(kotlinLike, "class")).toEqual(Result.succeed("`class`"))
  })

  it("refuses reserved words the strategy excepts", () => {
    expect(failure(rustLike, "self")).toEqual({
      reason: "reserved",
      index: undefined,
      message: '"self" is not a valid Rust identifier: it is a reserved word and can\'t be escaped'
    })
    expect(failure(rustLike, "_")).toMatchObject({ reason: "reserved" })
  })

  it("refuses reserved words in languages without escapes", () => {
    expect(failure(wgslLike, "var")).toMatchObject({ reason: "reserved" })
  })

  it("is case-sensitive about reserved words", () => {
    expect(text(rustLike, "Fn")).toEqual(Result.succeed("Fn"))
  })

  it("reports an invalid first character", () => {
    expect(failure(rustLike, "1st")).toEqual({
      reason: "invalidStart",
      index: 0,
      message:
        '"1st" is not a valid Rust identifier: it starts with a character not allowed first at index 0 and can\'t be escaped'
    })
  })

  it("reports the code unit index of an invalid later character", () => {
    // U+1D465 is a letter outside the BMP, two code units long.
    expect(failure(rustLike, "\u{1D465} y")).toMatchObject({ reason: "invalidCharacter", index: 2 })
    expect(failure(wgslLike, "ab-c")).toMatchObject({ reason: "invalidCharacter", index: 2 })
    expect(failure(wgslLike, "café")).toMatchObject({ reason: "invalidCharacter", index: 3 })
  })

  it("wraps invalid names only where the wrapped form allows them", () => {
    expect(text(kotlinLike, "my test")).toEqual(Result.succeed("`my test`"))
    expect(text(kotlinLike, "2fast")).toEqual(Result.succeed("`2fast`"))
    expect(failure(kotlinLike, "a.b")).toMatchObject({ reason: "invalidCharacter", index: 1 })
  })

  it("never prefix-escapes invalid characters", () => {
    expect(failure(rustLike, "my-crate")).toMatchObject({ reason: "invalidCharacter", index: 2 })
  })

  it("refuses the empty name, even where the wrapped form could hold it", () => {
    expect(failure(kotlinLike, "")).toEqual({
      reason: "empty",
      index: undefined,
      message: '"" is not a valid Kotlin identifier: it is empty and can\'t be escaped'
    })
  })
})
