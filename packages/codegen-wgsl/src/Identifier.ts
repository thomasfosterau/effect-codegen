/**
 * WGSL identifiers. WGSL has no way to escape a name, so reserved words, `_`
 * and names starting with `__` are refused rather than rewritten.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as String from "effect/String"

/**
 * The language name WGSL identifiers carry.
 *
 * @since 0.0.0
 * @category constants
 */
export const language = "WGSL"

const keywords = [
  "alias",
  "break",
  "case",
  "const",
  "const_assert",
  "continue",
  "continuing",
  "default",
  "diagnostic",
  "discard",
  "else",
  "enable",
  "false",
  "fn",
  "for",
  "if",
  "let",
  "loop",
  "override",
  "requires",
  "return",
  "struct",
  "switch",
  "true",
  "var",
  "while"
]

// The specification's reserved words: not keywords yet, but not identifiers.
const reservedWords = [
  "NULL",
  "Self",
  "abstract",
  "active",
  "alignas",
  "alignof",
  "as",
  "asm",
  "asm_fragment",
  "async",
  "attribute",
  "auto",
  "await",
  "become",
  "cast",
  "catch",
  "class",
  "co_await",
  "co_return",
  "co_yield",
  "coherent",
  "column_major",
  "common",
  "compile",
  "compile_fragment",
  "concept",
  "const_cast",
  "consteval",
  "constexpr",
  "constinit",
  "crate",
  "debugger",
  "decltype",
  "delete",
  "demote",
  "demote_to_helper",
  "do",
  "dynamic_cast",
  "enum",
  "explicit",
  "export",
  "extends",
  "extern",
  "external",
  "fallthrough",
  "filter",
  "final",
  "finally",
  "friend",
  "from",
  "fxgroup",
  "get",
  "goto",
  "groupshared",
  "highp",
  "impl",
  "implements",
  "import",
  "inline",
  "instanceof",
  "interface",
  "layout",
  "lowp",
  "macro",
  "macro_rules",
  "match",
  "mediump",
  "meta",
  "mod",
  "module",
  "move",
  "mut",
  "mutable",
  "namespace",
  "new",
  "nil",
  "noexcept",
  "noinline",
  "nointerpolation",
  "non_coherent",
  "noncoherent",
  "noperspective",
  "null",
  "nullptr",
  "of",
  "operator",
  "package",
  "packoffset",
  "partition",
  "pass",
  "patch",
  "pixelfragment",
  "precise",
  "precision",
  "premerge",
  "priv",
  "protected",
  "pub",
  "public",
  "readonly",
  "ref",
  "regardless",
  "register",
  "reinterpret_cast",
  "require",
  "resource",
  "restrict",
  "self",
  "set",
  "shared",
  "sizeof",
  "smooth",
  "snorm",
  "static",
  "static_assert",
  "static_cast",
  "std",
  "subroutine",
  "super",
  "target",
  "template",
  "this",
  "thread_local",
  "throw",
  "trait",
  "try",
  "type",
  "typedef",
  "typeid",
  "typename",
  "typeof",
  "union",
  "unless",
  "unorm",
  "unsafe",
  "unsized",
  "use",
  "using",
  "varying",
  "virtual",
  "volatile",
  "wgsl",
  "where",
  "with",
  "writeonly",
  "yield"
]

/**
 * WGSL's identifier rules: Unicode `XID_Start` / `XID_Continue` plus `_`,
 * with every keyword and reserved word refused. A lone `_` is the phony
 * assignment target, not a name, so it is refused too. Predeclared names such
 * as `vec3` or `max` are identifiers and may be shadowed.
 *
 * @since 0.0.0
 * @category rules
 */
export const rules: Identifier.Rules = {
  language,
  start: /^[\p{XID_Start}_]$/u,
  continue: /^\p{XID_Continue}$/u,
  reserved: HashSet.fromIterable([...keywords, ...reservedWords, "_"]),
  escape: Identifier.noEscape
}

/**
 * Makes a WGSL identifier, refusing reserved words and names starting with
 * `__`, which WGSL keeps for implementations.
 *
 * @example
 * ```ts
 * import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
 *
 * Identifier.make("position") // Success
 * Identifier.make("loop") // Failure: a keyword
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<Identifier.Identifier, Identifier.InvalidIdentifier> =>
  String.startsWith("__")(name)
    ? Result.fail(new Identifier.InvalidIdentifier({ language, input: name, reason: "invalidStart", index: 1 }))
    : Identifier.make(rules, name)

/**
 * An identifier made with WGSL's {@link rules}: the schema AST nodes use for
 * their names, so a name made for another language is refused.
 *
 * @since 0.0.0
 * @category schemas
 */
export const WgslIdentifier = Identifier.Identifier.check(
  Schema.makeFilter((id) => id.language === language || `expected a ${language} identifier, got a ${id.language} one`, {
    identifier: "WgslIdentifier",
    title: "WGSL identifier",
    description: "an identifier made with the WGSL rules"
  })
)
