/**
 * Interop with Effect's own `Codegen` module, which builds TypeScript modules
 * from text fragments and resolves names and imports. Print syntax trees into
 * its fragments, and turn its modules into source files to emit.
 *
 * @since 0.0.0
 */
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Codegen from "effect/Codegen"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import type * as Ast from "./Ast.ts"
import * as Identifier from "./Identifier.ts"
import * as Printer from "./Printer.ts"

/**
 * Resolves a `Codegen` binding, a declaration or an import, to the name its
 * module gives it, and records the import as used. Throws when the binding
 * belongs to another module, and throws `InvalidIdentifier` when the name
 * can't be bound in TypeScript, as a provided import's local name may not be.
 *
 * @since 0.0.0
 * @category models
 */
export type Resolve = (binding: Codegen.Binding) => CoreIdentifier.Identifier

/**
 * A node, or a function that builds one from the module's resolved names.
 * Use the function form when the node refers to `Codegen` bindings.
 *
 * @since 0.0.0
 * @category models
 */
export type Build<A> = A | ((resolve: Resolve) => A)

const resolver =
  (render: Codegen.Render): Resolve =>
  (binding) =>
    Result.getOrThrowWith(Identifier.make(render(binding)), (error) => error)

/**
 * Prints a document as a `Codegen` fragment, laying it out when the module
 * prints, so its bindings resolve to their final names. The document is laid
 * out from column zero: wrap the fragment in `Codegen.indent` when it sits in
 * an indented block, and parenthesise it where the surrounding text needs.
 *
 * @since 0.0.0
 * @category fragments
 */
export const fromDoc = (build: Build<Doc.Doc>, options?: CorePrinter.Options): Codegen.Fragment =>
  Codegen.deferred((render) =>
    CorePrinter.print(Predicate.isFunction(build) ? build(resolver(render)) : build, options)
  )

const printing =
  <A>(print: (node: A) => Doc.Doc) =>
  (build: Build<A>, options?: CorePrinter.Options): Codegen.Fragment =>
    fromDoc((resolve) => print(Predicate.isFunction(build) ? build(resolve) : build), options)

/**
 * Prints an expression as a `Codegen` fragment.
 *
 * @since 0.0.0
 * @category fragments
 */
export const expression: (build: Build<Ast.Expression>, options?: CorePrinter.Options) => Codegen.Fragment = printing(
  Printer.expression
)

/**
 * Prints a type as a `Codegen` fragment.
 *
 * @since 0.0.0
 * @category fragments
 */
export const type: (build: Build<Ast.Type>, options?: CorePrinter.Options) => Codegen.Fragment = printing(Printer.type)

/**
 * Prints a statement, such as a declaration for `Module.define`, as a
 * `Codegen` fragment.
 *
 * @since 0.0.0
 * @category fragments
 */
export const statement: (build: Build<Ast.Statement>, options?: CorePrinter.Options) => Codegen.Fragment = printing(
  Printer.statement
)

/**
 * Prints statements as one `Codegen` fragment, spaced as in a source file.
 *
 * @since 0.0.0
 * @category fragments
 */
export const statements: (
  build: Build<ReadonlyArray<Ast.Statement>>,
  options?: CorePrinter.Options
) => Codegen.Fragment = printing(Printer.statements)

/**
 * Prints a `Codegen` module as a document, kept exactly as the module prints
 * it: the layout options don't reflow it, and only the final line ending is
 * left to the printer.
 *
 * @since 0.0.0
 * @category conversions
 */
export const toDoc = (module: Codegen.Module): Doc.Doc => Doc.text(module.print().replace(/\r?\n$/, ""))

/**
 * Turns a `Codegen` module into a source file to emit with `Emitter.emit`.
 * The module prints when this is called: add declarations to it first.
 *
 * @since 0.0.0
 * @category conversions
 */
export const toSourceFile = (
  module: Codegen.Module,
  options: { readonly path: string; readonly header?: Doc.Doc }
): SourceFile.SourceFile => SourceFile.make({ ...options, content: toDoc(module) })
