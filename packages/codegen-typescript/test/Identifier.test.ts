import { assert, describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as Array from "effect/Array"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const ok = (result: Result.Result<{ readonly text: string }, unknown>): string =>
  Result.match(result, { onSuccess: (identifier) => identifier.text, onFailure: () => assert.fail("refused") })

const valid = <A>(result: Result.Result<A, unknown>): A =>
  Result.match(result, { onSuccess: (value) => value, onFailure: () => assert.fail("refused") })

const reason = (result: Result.Result<unknown, { readonly reason: string }>): string =>
  Result.match(result, { onSuccess: () => "accepted", onFailure: (error) => error.reason })

describe("Identifier", () => {
  it("accepts JavaScript's identifier characters", ({ expect }) => {
    expect(
      Array.map(["value", "$el", "_private", "café", "日本", "x\u200Cy", "℮"], (name) => ok(Identifier.make(name)))
    ).toEqual(["value", "$el", "_private", "café", "日本", "x\u200Cy", "℮"])
  })

  it("refuses names that aren't identifiers", ({ expect }) => {
    expect(Array.map(["", "1st", "a-b", "a b", "😀"], (name) => reason(Identifier.make(name)))).toEqual([
      "empty",
      "invalidStart",
      "invalidCharacter",
      "invalidCharacter",
      "invalidStart"
    ])
  })

  it("refuses every reserved word as a binding, but not as a name", () => {
    Array.forEach(Array.fromIterable(Identifier.reservedWords), (word) => {
      assert.strictEqual(reason(Identifier.make(word)), "reserved")
      assert.strictEqual(ok(Identifier.makeName(word)), word)
    })
  })

  it("accepts contextual keywords, which can be bound", ({ expect }) => {
    const contextual = ["as", "async", "of", "get", "set", "type", "from", "declare", "readonly", "keyof", "satisfies"]
    expect(Array.map(contextual, (name) => ok(Identifier.make(name)))).toEqual(contextual)
  })

  it("parses every reserved word as a property name and refuses it as a binding", ({ expect }) => {
    const words = Array.fromIterable(Identifier.reservedWords)
    const names = Array.map(words, (word) => Printer.print(Identifier.print(valid(Identifier.makeName(word)))))
    expect(
      TypeScriptSyntax.errors({
        "names.ts": names
          .map((name) => `o.${name}; ({ ${name}: 1 }); class C${name} { ${name}() {} #${name} = 1 }`)
          .join("\n")
      })
    ).toEqual([])
    // The parser or checker reports a binding of each reserved word.
    Array.forEach(words, (word) => {
      expect(TypeScriptSyntax.errors({ "binding.ts": `export {}; let ${word} = 1` }), word).not.toEqual([])
    })
  })

  it("only lets a binding hold an unreserved TypeScript name", ({ expect }) => {
    const isBinding = Schema.is(Identifier.Binding)
    expect(isBinding(valid(Identifier.make("value")))).toBe(true)
    expect(isBinding(valid(Identifier.makeName("class")))).toBe(false)
  })

  it("prints private names with a hash", ({ expect }) => {
    expect(Printer.print(Identifier.print(valid(Identifier.makePrivate("delete"))))).toBe("#delete")
    expect(reason(Identifier.makePrivate("a-b"))).toBe("invalidCharacter")
  })
})
