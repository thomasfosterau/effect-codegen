/**
 * Language-agnostic code generation primitives for Effect: documents, pretty-printing and file emission.
 *
 * @since 0.0.0
 */

/**
 * The name of this package.
 *
 * @since 0.0.0
 * @category metadata
 */
export const packageName = "@thomasfosterau/effect-codegen"

/**
 * A language-agnostic document algebra for pretty-printing.
 *
 * @since 0.0.0
 */
export * as Doc from "./Doc.ts"

/**
 * Lays documents out and prints them as strings.
 *
 * @since 0.0.0
 */
export * as Printer from "./Printer.ts"

/**
 * Generated source files: a path, a document and an optional header.
 *
 * @since 0.0.0
 */
export * as SourceFile from "./SourceFile.ts"

/**
 * Prints and writes source files through Effect's `FileSystem`.
 *
 * @since 0.0.0
 */
export * as Emitter from "./Emitter.ts"

/**
 * An in-memory `FileSystem` for tests and dry runs.
 *
 * @since 0.0.0
 */
export * as MemoryFileSystem from "./MemoryFileSystem.ts"

/**
 * Validated, per-language identifiers and their escaping strategies.
 *
 * @since 0.0.0
 */
export * as Identifier from "./Identifier.ts"

/**
 * Literal values and the strategies that write them as source text.
 *
 * @since 0.0.0
 */
export * as Literal from "./Literal.ts"

/**
 * Operator precedence, associativity and parenthesisation.
 *
 * @since 0.0.0
 */
export * as Precedence from "./Precedence.ts"

/**
 * Line, block and doc comments that nodes carry.
 *
 * @since 0.0.0
 */
export * as Trivia from "./Trivia.ts"

/**
 * What a target can express, and the error lowering reports when it can't.
 *
 * @since 0.0.0
 */
export * as Capability from "./Capability.ts"
