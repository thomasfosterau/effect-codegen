/**
 * Writes generated {@link SourceFile.SourceFile}s through Effect's
 * `FileSystem` and `Path` services, which the caller provides: a platform
 * layer for real files, or `MemoryFileSystem.layer` for tests.
 *
 * @since 0.0.0
 */
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as Schema from "effect/Schema"
import * as PlatformError from "effect/PlatformError"
import type * as Printer from "./Printer.ts"
import * as SourceFile from "./SourceFile.ts"

/**
 * How {@link emit} writes files. Every field is optional.
 *
 * @since 0.0.0
 * @category models
 */
export interface Options {
  /** The directory that file paths are relative to. Defaults to the working directory. */
  readonly directory?: string
  /** Report what would change without creating directories or writing files. Defaults to false. */
  readonly dryRun?: boolean
  /** How many files to emit at once. Defaults to 1. */
  readonly concurrency?: number | "unbounded"
  /** How to print each file; see `SourceFile.print`. */
  readonly printer?: Printer.Options
}

/**
 * What {@link emit} did with a file: wrote a new one, overwrote one whose
 * text differed, or left one that already had the same text.
 *
 * @since 0.0.0
 * @category models
 */
export type Status = "Created" | "Updated" | "Unchanged"

/**
 * The outcome of emitting one file.
 *
 * @since 0.0.0
 * @category models
 */
export interface Emitted {
  readonly file: SourceFile.SourceFile
  /** The absolute path the file was written to. */
  readonly path: string
  readonly status: Status
}

/**
 * Two files resolve to the same path. Nothing is written.
 *
 * @since 0.0.0
 * @category errors
 */
export class DuplicatePathError extends Schema.TaggedError<
  DuplicatePathError,
  { readonly DuplicatePathError: unique symbol }
>()("DuplicatePathError", {
  path: Schema.String
}) {
  override get message(): string {
    return `More than one file resolves to ${this.path}`
  }
}

/**
 * A file's path is absolute or leaves the output directory. Nothing is written.
 *
 * @since 0.0.0
 * @category errors
 */
export class OutsideDirectoryError extends Schema.TaggedError<
  OutsideDirectoryError,
  { readonly OutsideDirectoryError: unique symbol }
>()("OutsideDirectoryError", {
  path: Schema.String,
  directory: Schema.String
}) {
  override get message(): string {
    return `${this.path} is not inside ${this.directory}`
  }
}

/**
 * Reading, creating a directory for, or writing a file failed. Files emitted
 * before the failure stay written.
 *
 * @since 0.0.0
 * @category errors
 */
export class WriteError extends Schema.TaggedError<WriteError, { readonly WriteError: unique symbol }>()("WriteError", {
  path: Schema.String,
  cause: Schema.declare(PlatformError.isPlatformError)
}) {
  override get message(): string {
    return `Could not emit ${this.path}: ${this.cause.message}`
  }
}

/**
 * The errors {@link emit} fails with.
 *
 * @since 0.0.0
 * @category errors
 */
export type EmitError = DuplicatePathError | OutsideDirectoryError | WriteError

/**
 * Prints each file and writes it under `options.directory`, creating parent
 * directories as needed. A file whose current text already equals the
 * printed text is not rewritten, so its modification time is kept. Paths are
 * checked before anything is written: each must be relative, stay inside the
 * directory and differ from every other.
 *
 * @since 0.0.0
 * @category emitting
 */
export const emit = Effect.fn("Emitter.emit")(function* (
  files: Iterable<SourceFile.SourceFile>,
  options?: Options
): Effect.fn.Return<ReadonlyArray<Emitted>, EmitError, FileSystem.FileSystem | Path.Path> {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const directory = path.resolve(options?.directory ?? ".")
  const dryRun = options?.dryRun ?? false
  const printer = options?.printer ?? {}
  const resolved = yield* Effect.forEach(
    files,
    (file) =>
      Option.match(path.resolveWithin(directory, file.path), {
        onNone: () => Effect.fail(new OutsideDirectoryError({ path: file.path, directory })),
        onSome: (absolute) => Effect.succeed({ file, path: absolute })
      }),
    { concurrency: 1 }
  )
  yield* Option.match(firstDuplicate(Array.map(resolved, (entry) => entry.path)), {
    onNone: () => Effect.void,
    onSome: (duplicate) => Effect.fail(new DuplicatePathError({ path: duplicate }))
  })
  return yield* Effect.forEach(
    resolved,
    ({ file, path: absolute }) =>
      emitOne(fs, path, file, absolute, dryRun, printer).pipe(
        Effect.mapError((cause) => new WriteError({ path: absolute, cause }))
      ),
    { concurrency: options?.concurrency ?? 1 }
  )
})

const emitOne = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  file: SourceFile.SourceFile,
  absolute: string,
  dryRun: boolean,
  printer: Printer.Options
): Effect.Effect<Emitted, PlatformError.PlatformError> =>
  Effect.gen(function* () {
    const text = SourceFile.print(file, printer)
    const current = yield* readIfExists(fs, absolute)
    const status: Status = Option.match(current, {
      onNone: () => "Created",
      onSome: (existing) => (existing === text ? "Unchanged" : "Updated")
    })
    if (status !== "Unchanged" && !dryRun) {
      yield* fs.makeDirectory(path.dirname(absolute), { recursive: true })
      yield* fs.writeFileString(absolute, text)
    }

    return { file, path: absolute, status }
  })

const readIfExists = (fs: FileSystem.FileSystem, file: string) =>
  Effect.flatMap(fs.exists(file), (exists) => (exists ? Effect.asSome(fs.readFileString(file)) : Effect.succeedNone))

const firstDuplicate = (paths: ReadonlyArray<string>): Option.Option<string> => {
  const sorted = Array.sort(paths, Order.String)
  return Array.findFirst(sorted, (path, index) => index > 0 && sorted[index - 1] === path)
}
