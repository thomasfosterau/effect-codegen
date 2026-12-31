import { describe, expect, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Identifier from "@thomasfosterau/effect-codegen-csharp/Identifier"
import * as Array from "effect/Array"
import type * as HashSet from "effect/HashSet"
import * as Order from "effect/Order"
import * as Result from "effect/Result"
import * as Roslyn from "./utils/Roslyn.ts"

const text = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (id) => id.text, onFailure: (error) => error.reason })

const sorted = (set: HashSet.HashSet<string>) => Array.sort(Array.fromIterable(set), Order.String)
const keywords = sorted(Identifier.keywords)
const contextual = sorted(Identifier.contextualKeywords)

// Names that must print as something C# accepts as a declaration name.
const plain = [
  "value",
  "args",
  "get",
  "set",
  "init",
  "add",
  "remove",
  "naïve",
  "_private",
  "__",
  "π",
  "Ⅻ",
  "x1",
  "a_b",
  "Class"
]

describe("Identifier.make", () => {
  it("accepts plain names and common contextual keywords as written", () => {
    expect(Array.map(plain, text)).toEqual(plain)
  })

  it("prefixes every keyword with @", () => {
    expect(Array.map(keywords, text)).toEqual(Array.map(keywords, (keyword) => `@${keyword}`))
  })

  it("prefixes the contextual keywords a name could be mistaken for", () => {
    expect(Array.map(contextual, text)).toEqual(Array.map(contextual, (keyword) => `@${keyword}`))
  })

  it("refuses names it can't write", () => {
    expect(Array.map(["", "_", "2fast", "kebab-case", "a b", "a$b", "zero​width", "a.b"], text)).toEqual([
      "empty",
      "reserved",
      "invalidStart",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter",
      "invalidCharacter"
    ])
  })

  it("says why a name was refused", () => {
    expect(
      Result.match(Identifier.make("a-b"), { onSuccess: (id) => id.text, onFailure: (error) => error.message })
    ).toBe('"a-b" is not a valid C# identifier: it contains a character not allowed at index 1 and can\'t be escaped')
  })
})

layer(NodeServices.layer)("identifiers under Roslyn", (roslyn) => {
  roslyn.effect("compiles every accepted name as a type, a field, a method and a local", (ctx) => {
    const names = Array.map([...plain, ...keywords, ...contextual], text)
    const members = Array.map(
      names,
      (name, index) => `    int ${name}; void ${name}${index}() { int ${name} = 0; ${name}++; }`
    )
    const types = Array.map(names, (name) => `class ${name} {}`)
    return Roslyn.expectCompiles(ctx, ["namespace N;", "class C", "{", ...members, "}", ...types].join("\n"))
  })
})
