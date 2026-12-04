/**
 * TypeScript and JavaScript names. A binding (a variable, parameter, function
 * or class name) can't be a reserved word; a property or member name can.
 * Neither can be escaped, so a name that breaks the rules is refused.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

/**
 * The words no binding may use in a module, which is strict mode code: the
 * ECMAScript reserved words, the strict mode reserved words, `await` (reserved
 * in modules), and `arguments` and `eval`, which strict mode code can't
 * declare or assign.
 *
 * @see https://tc39.es/ecma262/#sec-keywords-and-reserved-words
 * @since 0.0.0
 * @category rules
 */
export const reservedWords: HashSet.HashSet<string> = HashSet.make(
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
  // Strict mode reserved words.
  "implements",
  "interface",
  "let",
  "package",
  "private",
  "protected",
  "public",
  "static",
  // Not reserved, but strict mode code can't bind them.
  "arguments",
  "eval"
)

const language = "TypeScript"

// `\p{ID_Start}` and `\p{ID_Continue}` include the Other_ID_Start and
// Other_ID_Continue characters, as the ECMAScript grammar does.
const start = /^[\p{ID_Start}$_]$/u
const continues = /^[\p{ID_Continue}$\u200C\u200D]$/u

/**
 * The rules for a binding identifier: `IdentifierStart` (a Unicode
 * `ID_Start` character, `$` or `_`) then `IdentifierPart` characters
 * (`ID_Continue`, `$`, ZWNJ or ZWJ), and not a {@link reservedWords} entry.
 * Unicode escapes in names aren't written, so nothing is escaped.
 *
 * @since 0.0.0
 * @category rules
 */
export const rules: CoreIdentifier.Rules = {
  language,
  start,
  continue: continues,
  reserved: reservedWords,
  escape: CoreIdentifier.noEscape
}

/**
 * The rules for an `IdentifierName`, as a property, member, export or label
 * name: the same characters, with every word allowed.
 *
 * @since 0.0.0
 * @category rules
 */
export const nameRules: CoreIdentifier.Rules = {
  ...rules,
  reserved: HashSet.empty()
}

/**
 * A name that can be bound: an identifier that isn't a reserved word. Nodes
 * that declare or reference a binding take this, so a name made with
 * {@link makeName} that happens to be reserved is refused there.
 *
 * @since 0.0.0
 * @category models
 */
export const Binding = CoreIdentifier.Identifier.check(
  Schema.makeFilter(
    (self) =>
      (self.language === language && !HashSet.has(reservedWords, self.text)) || "a reserved word can't be bound",
    {
      identifier: "TypeScriptBinding",
      title: "TypeScript binding",
      description: "a TypeScript identifier that isn't a reserved word"
    }
  )
)

/**
 * Checks `name` as a binding identifier, refusing reserved words.
 *
 * @example
 * ```ts
 * import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
 *
 * Identifier.make("value") // Success
 * Identifier.make("$el") // Success
 * Identifier.make("class") // Failure: reserved
 * Identifier.make("a-b") // Failure: invalidCharacter
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<CoreIdentifier.Identifier, CoreIdentifier.InvalidIdentifier> =>
  CoreIdentifier.make(rules, name)

/**
 * Checks `name` as an `IdentifierName`, for property names, member access
 * (`a.class`), import and export names and labels, where reserved words are
 * allowed.
 *
 * @since 0.0.0
 * @category constructors
 */
export const makeName = (name: string): Result.Result<CoreIdentifier.Identifier, CoreIdentifier.InvalidIdentifier> =>
  CoreIdentifier.make(nameRules, name)

/**
 * A private class member's name, `#name`. Any `IdentifierName` may follow
 * the `#`, reserved words included.
 *
 * @since 0.0.0
 * @category models
 */
export class PrivateIdentifier extends Schema.TaggedClass<
  PrivateIdentifier,
  { readonly PrivateIdentifier: unique symbol }
>()("PrivateIdentifier", {
  name: CoreIdentifier.Identifier
}) {}

/**
 * Checks `name` (without the `#`) and makes a private name.
 *
 * @since 0.0.0
 * @category constructors
 */
export const makePrivate = (name: string): Result.Result<PrivateIdentifier, CoreIdentifier.InvalidIdentifier> =>
  Result.map(makeName(name), (identifier) => new PrivateIdentifier({ name: identifier }))

/**
 * Prints a name as it is written in source.
 *
 * @since 0.0.0
 * @category printing
 */
export const print = (self: CoreIdentifier.Identifier | PrivateIdentifier): Doc.Doc =>
  Schema.is(PrivateIdentifier)(self) ? Doc.text(`#${self.name.text}`) : Doc.text(self.text)
