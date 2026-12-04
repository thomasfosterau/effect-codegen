/**
 * Swift identifiers: the characters Swift accepts and its keywords, which
 * are escaped with backticks.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"
import type * as Result from "effect/Result"
import * as Schema from "effect/Schema"

/**
 * Every keyword in The Swift Programming Language's lexical structure
 * reference that a plain identifier can't spell, contextual ones included:
 * backticks are always allowed, so escaping a contextual keyword is harmless.
 *
 * @since 0.0.0
 * @category rules
 */
export const keywords: HashSet.HashSet<string> = HashSet.make(
  // Declarations.
  "associatedtype",
  "borrowing",
  "class",
  "consuming",
  "deinit",
  "enum",
  "extension",
  "fileprivate",
  "func",
  "import",
  "init",
  "inout",
  "internal",
  "let",
  "nonisolated",
  "open",
  "operator",
  "private",
  "precedencegroup",
  "protocol",
  "public",
  "rethrows",
  "static",
  "struct",
  "subscript",
  "typealias",
  "var",
  // Statements.
  "break",
  "case",
  "catch",
  "continue",
  "default",
  "defer",
  "do",
  "else",
  "fallthrough",
  "for",
  "guard",
  "if",
  "in",
  "repeat",
  "return",
  "switch",
  "throw",
  "where",
  "while",
  // Expressions and types.
  "Any",
  "as",
  "await",
  "false",
  "is",
  "nil",
  "self",
  "Self",
  "super",
  "throws",
  "true",
  "try",
  // Patterns.
  "_"
)

/**
 * Swift's identifier rules. Keywords print in backticks (`` `default` ``),
 * except `_`, which is the wildcard pattern and can't name anything. Names
 * with characters outside Unicode's identifier properties are refused, since
 * raw identifiers (`` `hello world` ``) need Swift 6.2.
 *
 * @since 0.0.0
 * @category rules
 */
export const rules: Identifier.Rules = {
  language: "Swift",
  start: Identifier.unicodeStart,
  continue: Identifier.unicodeContinue,
  reserved: keywords,
  escape: (name, reason) => (name === "_" ? Option.none() : Identifier.wrap("`", "`")(name, reason))
}

/**
 * A core `Identifier` made with Swift's {@link rules}. Swift nodes use this
 * schema, so an identifier made for another language is refused.
 *
 * @since 0.0.0
 * @category models
 */
export const SwiftIdentifier = Identifier.Identifier.check(
  Schema.makeFilter((id) => id.language === "Swift" || `expected a Swift identifier, got a ${id.language} one`, {
    identifier: "SwiftIdentifier",
    title: "Swift identifier",
    description: "an identifier made with the Swift rules"
  })
)

/**
 * Validates `name` as a Swift identifier, escaping it when it is a keyword.
 *
 * @example
 * ```ts
 * import * as Identifier from "@thomasfosterau/effect-codegen-swift/Identifier"
 *
 * Identifier.make("default") // Success: text is "`default`"
 * Identifier.make("_") // Failure: the wildcard can't be an identifier
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<Identifier.Identifier, Identifier.InvalidIdentifier> =>
  Identifier.make(rules, name)
