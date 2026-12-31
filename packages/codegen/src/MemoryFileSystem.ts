/**
 * An in-memory `FileSystem` for tests and dry runs of `Emitter.emit`. It
 * supports the operations emission uses: checking, reading and writing
 * files, creating directories and listing them. Other operations fail with
 * `NotFound`.
 *
 * @since 0.0.0
 */
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"

type Entry = { readonly _tag: "File"; readonly data: Uint8Array } | { readonly _tag: "Directory" }

const directory: Entry = { _tag: "Directory" }

/**
 * A layer providing an in-memory `FileSystem`, holding `files` (paths to
 * UTF-8 text, with their parent directories), and a POSIX `Path`. Relative
 * paths are resolved against `/`. Each use of the layer starts from `files`.
 *
 * @since 0.0.0
 * @category layers
 */
export const layer = (
  files: Record.ReadonlyRecord<string, string> = {}
): Layer.Layer<FileSystem.FileSystem | Path.Path> =>
  Layer.effect(FileSystem.FileSystem)(
    Effect.gen(function* () {
      const path = yield* Path.Path
      const fs = make(path)
      yield* Effect.forEach(
        Record.toEntries(files),
        ([file, text]) =>
          fs
            .makeDirectory(path.dirname(path.resolve("/", file)), { recursive: true })
            .pipe(Effect.andThen(fs.writeFileString(file, text)), Effect.orDie),
        { concurrency: 1 }
      )

      return fs
    })
  ).pipe(Layer.provideMerge(Path.layer))

const fail = (tag: PlatformError.SystemErrorTag, method: string, path: string) =>
  Effect.fail(PlatformError.systemError({ _tag: tag, module: "FileSystem", method, pathOrDescriptor: path }))

const make = (path: Path.Path): FileSystem.FileSystem => {
  const entries = MutableHashMap.make<Array<readonly [string, Entry]>>(["/", directory])
  const resolve = (text: string) => path.resolve("/", text)
  const get = (text: string) => MutableHashMap.get(entries, text)
  const isDirectory = (text: string) => Option.exists(get(text), Predicate.isTagged("Directory"))

  const makeDirectory = (text: string, recursive: boolean): Effect.Effect<void, PlatformError.PlatformError> =>
    Option.match(get(text), {
      onSome: (entry) =>
        recursive && Predicate.isTagged(entry, "Directory")
          ? Effect.void
          : fail("AlreadyExists", "makeDirectory", text),
      onNone: () => {
        const parent = path.dirname(text)
        const ensureParent = recursive
          ? makeDirectory(parent, true)
          : isDirectory(parent)
            ? Effect.void
            : fail("NotFound", "makeDirectory", text)
        return Effect.andThen(
          ensureParent,
          Effect.sync(() => MutableHashMap.set(entries, text, directory))
        )
      }
    })

  const readFile = (text: string) =>
    Option.match(get(text), {
      onNone: () => fail("NotFound", "readFile", text),
      onSome: (entry) =>
        Predicate.isTagged(entry, "File")
          ? Effect.succeed(Uint8Array.from(entry.data))
          : fail("BadResource", "readFile", text)
    })

  const writeFile = (text: string, data: Uint8Array) =>
    !isDirectory(path.dirname(text))
      ? fail("NotFound", "writeFile", text)
      : isDirectory(text)
        ? fail("BadResource", "writeFile", text)
        : Effect.sync(() => {
            MutableHashMap.set(entries, text, { _tag: "File", data: Uint8Array.from(data) })
          })

  return FileSystem.makeNoop({
    access: (text) =>
      Effect.suspend(() => (Option.isSome(get(resolve(text))) ? Effect.void : fail("NotFound", "access", text))),
    exists: (text) => Effect.sync(() => MutableHashMap.has(entries, resolve(text))),
    makeDirectory: (text, options) => Effect.suspend(() => makeDirectory(resolve(text), options?.recursive ?? false)),
    readDirectory: (text) =>
      Effect.suspend(() => {
        const dir = resolve(text)
        return isDirectory(dir)
          ? Effect.succeed(
              pipe(
                Array.fromIterable(MutableHashMap.keys(entries)),
                Array.filter((key) => key !== dir && path.dirname(key) === dir),
                Array.map((key) => path.basename(key))
              )
            )
          : fail("NotFound", "readDirectory", text)
      }),
    readFile: (text) => Effect.suspend(() => readFile(resolve(text))),
    readFileString: (text, encoding) =>
      Effect.flatMap(
        Effect.suspend(() => readFile(resolve(text))),
        (data) =>
          Effect.try({
            try: () => new TextDecoder(encoding).decode(data),
            catch: (cause) =>
              PlatformError.badArgument({
                module: "FileSystem",
                method: "readFileString",
                description: "invalid encoding",
                cause
              })
          })
      ),
    writeFile: (text, data) => Effect.suspend(() => writeFile(resolve(text), data)),
    writeFileString: (part, text) => Effect.suspend(() => writeFile(resolve(part), new TextEncoder().encode(text)))
  })
}
