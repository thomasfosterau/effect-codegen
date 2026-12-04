/**
 * Renders a {@link Doc.Doc} to a string, choosing for each group whether it
 * fits on the line, with the layout of Wadler's "prettier printer" and
 * Prettier's printer.
 *
 * @since 0.0.0
 */
import * as Doc from "./Doc.ts"
import { dual } from "effect/Function"
import * as internal from "./internal/layout.ts"

/**
 * How {@link print} lays a document out. Every field is optional.
 *
 * @since 0.0.0
 * @category models
 */
export interface Options {
  /** The page width in columns that groups try to fit in. Defaults to 80; `Infinity` never breaks a group. */
  readonly width?: number
  /** Columns per indentation level when indenting with spaces. Defaults to 2. */
  readonly indentWidth?: number
  /** Indent each level with a tab; alignment after the last level stays as spaces. Defaults to false. */
  readonly useTabs?: boolean
  /** Columns a tab counts as when measuring lines. Defaults to `indentWidth`. */
  readonly tabWidth?: number
  /** The line ending to print. Defaults to `"\n"`. */
  readonly lineEnding?: "\n" | "\r\n"
  /** Remove spaces and tabs from the end of each line the printer breaks. Defaults to true. */
  readonly trimTrailingWhitespace?: boolean
  /** End non-empty output with a line ending, adding one if needed. Defaults to false. */
  readonly finalNewline?: boolean
}

/**
 * Lays a document out and prints it. Each group prints flat when it, and
 * the rest of its line, fits in the remaining width, and breaks otherwise;
 * a hard line, a break parent or a group that must break also breaks every
 * enclosing group. Line suffixes print just before the next line break.
 * Text is measured in code points. Any line break inside text is printed as
 * a literal line, without indentation, and breaks the enclosing groups.
 *
 * The printer is stack-safe: document depth never reaches the call stack.
 *
 * @since 0.0.0
 * @category printing
 */
export const print: {
  (options?: Options): (self: Doc.Doc) => string
  (self: Doc.Doc, options?: Options): string
} = dual(
  (args) => Doc.isDoc(args[0]),
  (self: Doc.Doc, options?: Options): string => {
    const indentWidth = options?.indentWidth ?? 2
    return internal.layout(self, {
      width: options?.width ?? 80,
      indentWidth,
      useTabs: options?.useTabs ?? false,
      tabWidth: options?.tabWidth ?? indentWidth,
      lineEnding: options?.lineEnding ?? "\n",
      trimTrailingWhitespace: options?.trimTrailingWhitespace ?? true,
      finalNewline: options?.finalNewline ?? false
    })
  }
)
