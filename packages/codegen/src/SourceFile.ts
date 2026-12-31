/**
 * A generated source file: where it goes and the document it prints, in any
 * language. Emit a set of them with `Emitter.emit`.
 *
 * @since 0.0.0
 */
import * as Doc from "./Doc.ts"
import { dual } from "effect/Function"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Printer from "./Printer.ts"

/**
 * A file to generate.
 *
 * @since 0.0.0
 * @category models
 */
export interface SourceFile {
  /** Where to write the file, relative to the directory it is emitted into. */
  readonly path: string
  /** The file's contents. */
  readonly content: Doc.Doc
  /**
   * Printed above the content, followed by a blank line; typically a
   * "generated, do not edit" comment in the file's language.
   */
  readonly header: Option.Option<Doc.Doc>
}

/**
 * Makes a {@link SourceFile}.
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (options: {
  readonly path: string
  readonly content: Doc.Doc
  readonly header?: Doc.Doc
}): SourceFile => ({
  path: options.path,
  content: options.content,
  header: Option.fromUndefinedOr(options.header)
})

/**
 * Prints a file's header and content as the text to write. Unlike
 * `Printer.print`, `finalNewline` defaults to true, so the file ends with a
 * line ending.
 *
 * @since 0.0.0
 * @category printing
 */
export const print: {
  (options?: Printer.Options): (self: SourceFile) => string
  (self: SourceFile, options?: Printer.Options): string
} = dual(
  (args) => isSourceFile(args[0]),
  (self: SourceFile, options?: Printer.Options): string =>
    Printer.print(
      Option.match(self.header, {
        onNone: () => self.content,
        onSome: (header) => Doc.concat(header, Doc.hardline, Doc.hardline, self.content)
      }),
      { ...options, finalNewline: options?.finalNewline ?? true }
    )
)

const isSourceFile = (input: unknown): input is SourceFile =>
  Predicate.hasProperty(input, "path") && Predicate.hasProperty(input, "content") && Doc.isDoc(input.content)
