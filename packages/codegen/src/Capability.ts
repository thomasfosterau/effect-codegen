/**
 * What a target can express, as plain data: a record keyed by a shared
 * vocabulary, which only the lowering of abstract operations reads.
 *
 * @since 0.0.0
 */
import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Schema from "effect/Schema"

/**
 * The capability vocabulary. Languages never invent keys of their own, so
 * lowering code can rely on these across languages.
 *
 * @since 0.0.0
 * @category models
 */
export const Capability = Schema.Literals([
  "recursion",
  "strings",
  "closures",
  "structTypes",
  "taggedUnions",
  "untaggedUnions",
  "exceptions",
  "int64",
  "float16",
  "generics",
  "growableSequences",
  "optionals",
  "stringInterpolation"
])

/**
 * @since 0.0.0
 * @category models
 */
export type Capability = typeof Capability.Type

/**
 * Whether a target has each capability.
 *
 * @since 0.0.0
 * @category models
 */
export type CapabilitySet = { readonly [K in Capability]: boolean }

/**
 * A capability set with exactly the `supported` capabilities.
 *
 * @example
 * ```ts
 * import * as Capability from "@thomasfosterau/effect-codegen/Capability"
 *
 * const wgsl = Capability.make(["structTypes", "float16"])
 * wgsl.closures // false
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (supported: Iterable<Capability>): CapabilitySet => {
  const set = Array.fromIterable(supported)
  const has = (capability: Capability) => Array.contains(set, capability)
  return {
    recursion: has("recursion"),
    strings: has("strings"),
    closures: has("closures"),
    structTypes: has("structTypes"),
    taggedUnions: has("taggedUnions"),
    untaggedUnions: has("untaggedUnions"),
    exceptions: has("exceptions"),
    int64: has("int64"),
    float16: has("float16"),
    generics: has("generics"),
    growableSequences: has("growableSequences"),
    optionals: has("optionals"),
    stringInterpolation: has("stringInterpolation")
  }
}

/**
 * Every capability, minus `without`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const allExcept = (without: Iterable<Capability>): CapabilitySet => {
  const excluded = Array.fromIterable(without)
  return make(Array.filter(Capability.literals, (key) => !Array.contains(excluded, key)))
}

/**
 * The capabilities of the target being lowered to.
 *
 * @since 0.0.0
 * @category services
 */
export class Capabilities extends Context.Service<Capabilities, CapabilitySet>()(
  "@thomasfosterau/effect-codegen/Capability/Capabilities"
) {}

/**
 * A construct the target can't express, found while lowering. `language`
 * names the target language; `reason` says what needed the capability.
 *
 * @since 0.0.0
 * @category errors
 */
export class Unsupported extends Schema.TaggedError<Unsupported, { readonly Unsupported: unique symbol }>()(
  "Unsupported",
  {
    language: Schema.String,
    capability: Capability,
    reason: Schema.String
  }
) {
  override get message(): string {
    return `${this.language} lacks ${this.capability}: ${this.reason}`
  }
}
