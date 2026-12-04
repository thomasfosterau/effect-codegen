import { describe, expect, it } from "@effect/vitest"
import * as Codegen from "@thomasfosterau/effect-codegen"

// A smoke test: Vitest runs here and the package name resolves to `src/`.
describe("@thomasfosterau/effect-codegen", () => {
  it("resolves the package by name", () => {
    expect(Codegen.packageName).toBe("@thomasfosterau/effect-codegen")
  })
})
