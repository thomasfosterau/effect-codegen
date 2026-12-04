/**
 * Rust identifiers: the rules names are checked against, and raw-identifier
 * escaping (`r#type`) for keywords.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import type * as Result from "effect/Result"
import * as Schema from "effect/Schema"

/**
 * Keywords in use in Rust 2024, which can't be plain identifiers.
 *
 * @see https://doc.rust-lang.org/reference/keywords.html
 * @since 0.0.0
 * @category keywords
 */
export const strictKeywords: ReadonlyArray<string> = [
  "as",
  "async",
  "await",
  "break",
  "const",
  "continue",
  "crate",
  "dyn",
  "else",
  "enum",
  "extern",
  "false",
  "fn",
  "for",
  "if",
  "impl",
  "in",
  "let",
  "loop",
  "match",
  "mod",
  "move",
  "mut",
  "pub",
  "ref",
  "return",
  "self",
  "Self",
  "static",
  "struct",
  "super",
  "trait",
  "true",
  "type",
  "unsafe",
  "use",
  "where",
  "while"
]

/**
 * Keywords reserved for future use in Rust 2024 (`gen` from that edition on).
 *
 * @since 0.0.0
 * @category keywords
 */
export const reservedKeywords: ReadonlyArray<string> = [
  "abstract",
  "become",
  "box",
  "do",
  "final",
  "gen",
  "macro",
  "override",
  "priv",
  "try",
  "typeof",
  "unsized",
  "virtual",
  "yield"
]

/**
 * The keywords that can't be raw identifiers either, so can never name
 * anything a user defines. `self`, `Self`, `super` and `crate` still begin
 * paths: see `Ast.PathSegment`.
 *
 * @since 0.0.0
 * @category keywords
 */
export const unescapable: ReadonlyArray<string> = ["self", "Self", "super", "crate", "_"]

/**
 * Rust's identifier rules: Unicode `XID_Start`/`XID_Continue` names (as
 * stable since Rust 1.53), with keywords written as raw identifiers. `_` on
 * its own is a pattern, not an identifier, so it is refused.
 *
 * @since 0.0.0
 * @category rules
 */
export const rules: Identifier.Rules = {
  language: "Rust",
  start: Identifier.unicodeStart,
  continue: Identifier.unicodeContinue,
  reserved: HashSet.fromIterable([...strictKeywords, ...reservedKeywords, "_"]),
  escape: Identifier.prefix("r#", { except: unescapable })
}

/**
 * Makes a Rust identifier, escaping keywords (`type` becomes `r#type`) and
 * failing on names Rust can't write.
 *
 * @example
 * ```ts
 * import * as Ident from "@thomasfosterau/effect-codegen-rust/Ident"
 *
 * Ident.make("type") // Success: text is "r#type"
 * Ident.make("self") // Failure: `self` can't be a raw identifier
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<Identifier.Identifier, Identifier.InvalidIdentifier> =>
  Identifier.make(rules, name)

/**
 * The schema for an identifier made by {@link make}: an `Identifier` whose
 * language is Rust, so names checked against another language's rules are
 * refused.
 *
 * @since 0.0.0
 * @category schemas
 */
export const Ident = Identifier.Identifier.check(
  Schema.makeFilter((id) => id.language === rules.language || `expected a Rust identifier, got a ${id.language} one`, {
    identifier: "RustIdent",
    title: "Rust identifier",
    description: "an identifier checked against Rust's rules"
  })
)
