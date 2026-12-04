/**
 * C# names: the identifier rules from the language specification, with
 * keywords escaped by the `@` prefix.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"

/**
 * The reserved keywords, which are never identifiers unless prefixed with
 * `@`.
 *
 * @see https://learn.microsoft.com/dotnet/csharp/language-reference/keywords/
 * @since 0.0.0
 * @category rules
 */
export const keywords: HashSet.HashSet<string> = HashSet.make(
  "abstract",
  "as",
  "base",
  "bool",
  "break",
  "byte",
  "case",
  "catch",
  "char",
  "checked",
  "class",
  "const",
  "continue",
  "decimal",
  "default",
  "delegate",
  "do",
  "double",
  "else",
  "enum",
  "event",
  "explicit",
  "extern",
  "false",
  "finally",
  "fixed",
  "float",
  "for",
  "foreach",
  "goto",
  "if",
  "implicit",
  "in",
  "int",
  "interface",
  "internal",
  "is",
  "lock",
  "long",
  "namespace",
  "new",
  "null",
  "object",
  "operator",
  "out",
  "override",
  "params",
  "private",
  "protected",
  "public",
  "readonly",
  "ref",
  "return",
  "sbyte",
  "sealed",
  "short",
  "sizeof",
  "stackalloc",
  "static",
  "string",
  "struct",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "uint",
  "ulong",
  "unchecked",
  "unsafe",
  "ushort",
  "using",
  "virtual",
  "void",
  "volatile",
  "while"
)

/**
 * The contextual keywords that are also escaped. Each is a keyword only in
 * some positions (`var` as a type, `await` in an async method, `field` in an
 * accessor, `where` in a query), and a name spelled like one would read as
 * the keyword there. `@` makes any name an identifier without changing it, so
 * escaping them everywhere is always safe. The accessor names (`get`, `set`,
 * `init`, `add`, `remove`), `value` and `args`, which are common names and
 * only keywords where no name can go, stay plain.
 *
 * @see https://learn.microsoft.com/dotnet/csharp/language-reference/keywords/#contextual-keywords
 * @since 0.0.0
 * @category rules
 */
export const contextualKeywords: HashSet.HashSet<string> = HashSet.make(
  "allows",
  "and",
  "ascending",
  "async",
  "await",
  "by",
  "descending",
  "dynamic",
  "equals",
  "extension",
  "field",
  "file",
  "from",
  "global",
  "group",
  "into",
  "join",
  "let",
  "managed",
  "nameof",
  "nint",
  "not",
  "notnull",
  "nuint",
  "on",
  "or",
  "orderby",
  "partial",
  "record",
  "required",
  "scoped",
  "select",
  "unmanaged",
  "var",
  "when",
  "where",
  "with",
  "yield"
)

/**
 * C#'s identifier rules: a letter (including letter numbers) or `_` first,
 * then letters, decimal digits, connectors and combining marks. The
 * specification also allows formatting characters, which the compiler
 * drops, so two different names could compare equal: they're refused. Names
 * with characters outside these can't be escaped; keywords are prefixed with
 * `@`.
 *
 * @see https://learn.microsoft.com/dotnet/csharp/language-reference/language-specification/lexical-structure#643-identifiers
 * @since 0.0.0
 * @category rules
 */
export const rules: CoreIdentifier.Rules = {
  language: "C#",
  start: /^[\p{L}\p{Nl}_]$/u,
  continue: /^[\p{L}\p{Nl}\p{Nd}\p{Pc}\p{Mn}\p{Mc}]$/u,
  reserved: HashSet.union(keywords, contextualKeywords),
  escape: CoreIdentifier.prefix("@")
}

/**
 * Checks `name` against C#'s rules, prefixing keywords with `@`. A lone `_`
 * is refused: in most positions it is a discard, not a name.
 *
 * @example
 * ```ts
 * import * as Identifier from "@thomasfosterau/effect-codegen-csharp/Identifier"
 *
 * Identifier.make("value") // Success: text is "value"
 * Identifier.make("class") // Success: text is "@class"
 * Identifier.make("a-b") // Failure: InvalidIdentifier
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<CoreIdentifier.Identifier, CoreIdentifier.InvalidIdentifier> =>
  name === "_"
    ? Result.fail(new CoreIdentifier.InvalidIdentifier({ language: rules.language, input: name, reason: "reserved" }))
    : CoreIdentifier.make(rules, name)

/**
 * Prints a name as it is written in source.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: CoreIdentifier.Identifier): Doc.Doc => Doc.text(self.text)
