import { describe, expect, it } from "@effect/vitest"
import * as Swift from "@thomasfosterau/effect-codegen-swift"

describe("@thomasfosterau/effect-codegen-swift", () => {
  it("resolves the package by name", () => {
    expect(Swift.packageName).toBe("@thomasfosterau/effect-codegen-swift")
  })
})
