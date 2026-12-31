/**
 * Identifiers validated against a language's rules when they are made, so a
 * printer can emit `text` without checking it again.
 *
 * @since 0.0.0
 */
import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as String from "effect/String"

/**
 * Why a name needs escaping: it is a reserved word, or it contains characters
 * the language's plain identifiers can't.
 *
 * @since 0.0.0
 * @category models
 */
export type EscapeReason = "reserved" | "invalidCharacters"

/**
 * A language's way of writing a name it can't write plainly, such as Kotlin's
 * backticks or Rust's `r#`. Returns `None` when the name can't be escaped.
 *
 * @since 0.0.0
 * @category models
 */
export type Escape = (name: string, reason: EscapeReason) => Option.Option<string>

/**
 * What a language accepts as an identifier. `start` and `continue` each test
 * one code point; `reserved` holds the words that must be escaped or refused.
 *
 * @since 0.0.0
 * @category models
 */
export interface Rules {
  readonly language: string
  readonly start: RegExp
  readonly continue: RegExp
  readonly reserved: HashSet.HashSet<string>
  readonly escape: Escape
}

/**
 * Letters, digits and `_` in ASCII only, for `Rules.start` and
 * `Rules.continue`.
 *
 * @since 0.0.0
 * @category character classes
 */
export const asciiStart: RegExp = /^[A-Za-z_]$/

/**
 * @since 0.0.0
 * @category character classes
 */
export const asciiContinue: RegExp = /^[A-Za-z0-9_]$/

/**
 * Unicode identifier characters (the `ID_Start` and `ID_Continue` properties)
 * plus `_`, the base most languages extend.
 *
 * @since 0.0.0
 * @category character classes
 */
export const unicodeStart: RegExp = /^[\p{ID_Start}_]$/u

/**
 * @since 0.0.0
 * @category character classes
 */
export const unicodeContinue: RegExp = /^\p{ID_Continue}$/u

/**
 * An {@link Escape} for languages that have none: every reserved word and
 * invalid name is refused.
 *
 * @since 0.0.0
 * @category escapes
 */
export const noEscape: Escape = () => Option.none()

/**
 * Escapes by wrapping the name, as Swift and Kotlin do with backticks.
 * Reserved words are always wrapped; a name with invalid characters only when
 * `allowsInvalid` accepts it, since most languages limit what the wrapped form
 * may contain.
 *
 * @since 0.0.0
 * @category escapes
 */
export const wrap =
  (open: string, close: string, options?: { readonly allowsInvalid?: (name: string) => boolean }): Escape =>
  (name, reason) =>
    reason === "reserved" || options?.allowsInvalid?.(name) === true
      ? Option.some(`${open}${name}${close}`)
      : Option.none()

/**
 * Escapes reserved words with a prefix, as Rust does with `r#`. Names in
 * `except` (Rust's `self`, `crate`, `_`, …) can't be escaped; names with
 * invalid characters never can.
 *
 * @since 0.0.0
 * @category escapes
 */
export const prefix = (marker: string, options?: { readonly except?: Iterable<string> }): Escape => {
  const except = HashSet.fromIterable(options?.except ?? [])
  return (name, reason) =>
    reason === "reserved" && !HashSet.has(except, name) ? Option.some(`${marker}${name}`) : Option.none()
}

/**
 * A name that is a valid identifier in `language`. `name` is the name as
 * given; `text` is how it is written in source, escaped where needed. Make one
 * with {@link make}, which checks the language's rules.
 *
 * @since 0.0.0
 * @category models
 */
export class Identifier extends Schema.TaggedClass<Identifier, { readonly Identifier: unique symbol }>()("Identifier", {
  language: Schema.String,
  name: Schema.String,
  text: Schema.String
}) {}

/**
 * Why a name was refused. `input` is the name as given; `index` is the code
 * unit offset of the first offending character, where there is one.
 *
 * @since 0.0.0
 * @category errors
 */
export class InvalidIdentifier extends Schema.TaggedError<
  InvalidIdentifier,
  { readonly InvalidIdentifier: unique symbol }
>()("InvalidIdentifier", {
  language: Schema.String,
  input: Schema.String,
  reason: Schema.Literals(["empty", "invalidStart", "invalidCharacter", "reserved"]),
  index: Schema.optionalKey(Schema.Int)
}) {
  override get message(): string {
    const at = this.index === undefined ? "" : ` at index ${this.index}`
    const what = {
      empty: "is empty",
      invalidStart: `starts with a character not allowed first${at}`,
      invalidCharacter: `contains a character not allowed${at}`,
      reserved: "is a reserved word"
    }[this.reason]
    return `"${this.input}" is not a valid ${this.language} identifier: it ${what} and can't be escaped`
  }
}

const firstInvalid = (rules: Rules, name: string): Option.Option<{ index: number; first: boolean }> => {
  const chars = Array.fromIterable(name)
  return Option.map(
    Array.findFirstIndex(chars, (char, index) => !(index === 0 ? rules.start : rules.continue).test(char)),
    (index) => ({ index: Array.take(chars, index).join("").length, first: index === 0 })
  )
}

const escapeOrFail = (
  rules: Rules,
  name: string,
  reason: EscapeReason,
  error: () => InvalidIdentifier
): Result.Result<Identifier, InvalidIdentifier> =>
  Option.match(rules.escape(name, reason), {
    onNone: () => Result.fail(error()),
    onSome: (text) => Result.succeed(new Identifier({ language: rules.language, name, text }))
  })

/**
 * Validates `name` against `rules`, escaping it when it is reserved or has
 * invalid characters and the language can escape it.
 *
 * @example
 * ```ts
 * import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
 * import * as HashSet from "effect/HashSet"
 *
 * const kotlin: Identifier.Rules = {
 *   language: "Kotlin",
 *   start: Identifier.unicodeStart,
 *   continue: Identifier.unicodeContinue,
 *   reserved: HashSet.make("class", "fun", "val"),
 *   escape: Identifier.wrap("`", "`")
 * }
 * Identifier.make(kotlin, "fun") // Success: text is "`fun`"
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (rules: Rules, name: string): Result.Result<Identifier, InvalidIdentifier> => {
  const { language } = rules
  if (String.isEmpty(name)) {
    return Result.fail(new InvalidIdentifier({ language, input: name, reason: "empty" }))
  }
  const invalid = firstInvalid(rules, name)
  if (Option.isSome(invalid)) {
    const { first, index } = invalid.value
    return escapeOrFail(
      rules,
      name,
      "invalidCharacters",
      () => new InvalidIdentifier({ language, input: name, index, reason: first ? "invalidStart" : "invalidCharacter" })
    )
  }
  if (HashSet.has(rules.reserved, name)) {
    return escapeOrFail(
      rules,
      name,
      "reserved",
      () => new InvalidIdentifier({ language, input: name, reason: "reserved" })
    )
  }
  return Result.succeed(new Identifier({ language, name, text: name }))
}
