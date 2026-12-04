import { describe, expect, it } from "@effect/vitest"
import * as Capability from "@thomasfosterau/effect-codegen/Capability"

describe("Capability", () => {
  it("makes a set with exactly the given capabilities", () => {
    const set = Capability.make(["strings", "closures"])
    expect(set.strings).toBe(true)
    expect(set.closures).toBe(true)
    expect(set.recursion).toBe(false)
  })

  it("makes a set with every capability but the excluded ones", () => {
    const set = Capability.allExcept(["float16"])
    expect(set.float16).toBe(false)
    expect(set.growableSequences).toBe(true)
  })

  it("says what is missing and why", () => {
    const error = new Capability.Unsupported({ language: "WGSL", capability: "strings", reason: "a string literal" })
    expect(error.message).toBe("WGSL lacks strings: a string literal")
  })
})
