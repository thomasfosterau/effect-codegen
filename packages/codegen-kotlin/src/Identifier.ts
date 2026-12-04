/**
 * Kotlin names: the identifier rules from the language specification, with
 * hard keywords and invalid names escaped in backticks.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"

/**
 * The hard keywords, which can only be used as names in backticks. Soft and
 * modifier keywords (`get`, `data`, `open`, …) are ordinary identifiers.
 *
 * @see https://kotlinlang.org/docs/keyword-reference.html#hard-keywords
 * @since 0.0.0
 * @category rules
 */
export const hardKeywords: HashSet.HashSet<string> = HashSet.make(
  "as",
  "break",
  "class",
  "continue",
  "do",
  "else",
  "false",
  "for",
  "fun",
  "if",
  "in",
  "interface",
  "is",
  "null",
  "object",
  "package",
  "return",
  "super",
  "this",
  "throw",
  "true",
  "try",
  "typealias",
  "typeof",
  "val",
  "var",
  "when",
  "while"
)

// Backticked names can't hold a backtick or line break, and the JVM refuses
// these characters in the names it emits.
const unescapable = /[`\r\n.;:/\\[\]<>]/

/**
 * Kotlin's identifier rules: a letter or `_` first, then letters, `_` or
 * decimal digits. The specification also allows letter numbers (`Ⅻ`), but
 * the compiler's lexer doesn't. Anything else, hard keywords included, is
 * written in backticks when the backticked form allows it.
 *
 * @since 0.0.0
 * @category rules
 */
export const rules: CoreIdentifier.Rules = {
  language: "Kotlin",
  start: /^[\p{L}_]$/u,
  continue: /^[\p{L}\p{Nd}_]$/u,
  reserved: hardKeywords,
  escape: CoreIdentifier.wrap("`", "`", { allowsInvalid: (name) => !unescapable.test(name) })
}

const underscores = /^_+$/

/**
 * Checks `name` against Kotlin's rules, escaping it in backticks where
 * needed. Names made only of underscores are reserved, backticked or not.
 *
 * @example
 * ```ts
 * import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
 *
 * Identifier.make("value") // Success: text is "value"
 * Identifier.make("object") // Success: text is "`object`"
 * Identifier.make("a.b") // Failure: InvalidIdentifier
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<CoreIdentifier.Identifier, CoreIdentifier.InvalidIdentifier> =>
  underscores.test(name)
    ? Result.fail(new CoreIdentifier.InvalidIdentifier({ language: rules.language, input: name, reason: "reserved" }))
    : CoreIdentifier.make(rules, name)

/**
 * Prints a name as it is written in source.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: CoreIdentifier.Identifier): Doc.Doc => Doc.text(self.text)
