// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ident from "@thomasfosterau/effect-codegen-rust/Ident"
import * as Result from "effect/Result"

/** A Rust identifier the test knows is valid. */
export const id = (name: string): Identifier.Identifier =>
  Result.match(Ident.make(name), { onSuccess: (ident) => ident, onFailure: (error) => assert.fail(error.message) })
