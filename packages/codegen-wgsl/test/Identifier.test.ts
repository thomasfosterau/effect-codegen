import { assert, describe, expect, it } from "@effect/vitest"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"

const reason = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (id) => id.text, onFailure: (error) => error.reason })

describe("Identifier", () => {
  it("accepts plain, Unicode and predeclared names", () => {
    expect(["position", "_x", "x_1", "Δt", "vec3", "max"].map(reason)).toEqual([
      "position",
      "_x",
      "x_1",
      "Δt",
      "vec3",
      "max"
    ])
  })

  it("refuses keywords and reserved words, since WGSL can't escape them", () => {
    expect(["loop", "fn", "true", "Self", "static", "_"].map(reason)).toEqual(Array(6).fill("reserved"))
  })

  it("refuses names WGSL keeps for implementations and malformed names", () => {
    expect(["__x", "", "1x", "a-b"].map(reason)).toEqual(["invalidStart", "empty", "invalidStart", "invalidCharacter"])
  })

  it("keeps identifiers made for other languages out of WGSL nodes", () => {
    const rust = CoreIdentifier.make(
      {
        language: "Rust",
        start: CoreIdentifier.asciiStart,
        continue: CoreIdentifier.asciiContinue,
        reserved: HashSet.make("loop"),
        escape: CoreIdentifier.prefix("r#")
      },
      "loop"
    )
    expect(() => new Ast.Ident({ name: Result.getOrElse(rust, (error) => assert.fail(error.message)) })).toThrow(
      "Schema validation failed"
    )
  })
})
