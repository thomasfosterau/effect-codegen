/**
 * An in-memory `FileSystem` for tests and dry runs of `Emitter.emit`. It
 * supports the operations emission uses: checking, reading and writing
 * files, creating directories and listing them. Other operations fail with
 * `NotFound`.
 *
 * @since 0.0.0
 */
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"
import * as P from "effect/Predicate"
import * as R from "effect/Record"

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
export const layer = (files: R.ReadonlyRecord<string, string> = {}): Layer.Layer<FileSystem.FileSystem | Path.Path> =>
  Layer.effect(FileSystem.FileSystem)(
    Effect.gen(function* () {
      const path = yield* Path.Path
      const fs = make(path)
      yield* Effect.forEach(
        R.toEntries(files),
        ([file, text]) =>
          fs
            .makeDirectory(path.dirname(path.resolve("/", file)), { recursive: true })
            .pipe(Effect.andThen(fs.writeFileString(file, text)), Effect.orDie),
        { concurrency: 1 }
      )
      return fs
    })
  ).pipe(Layer.provideMerge(Path.layer))

const fail = (tag: PlatformError.SystemErrorTag, method: string, p: string) =>
  Effect.fail(PlatformError.systemError({ _tag: tag, module: "FileSystem", method, pathOrDescriptor: p }))

const make = (path: Path.Path): FileSystem.FileSystem => {
  const entries = MutableHashMap.make<Array<readonly [string, Entry]>>(["/", directory])
  const resolve = (p: string) => path.resolve("/", p)
  const get = (p: string) => MutableHashMap.get(entries, p)
  const isDirectory = (p: string) => Option.exists(get(p), P.isTagged("Directory"))

  const makeDirectory = (p: string, recursive: boolean): Effect.Effect<void, PlatformError.PlatformError> =>
    Option.match(get(p), {
      onSome: (entry) =>
        recursive && P.isTagged(entry, "Directory") ? Effect.void : fail("AlreadyExists", "makeDirectory", p),
      onNone: () => {
        const parent = path.dirname(p)
        const ensureParent = recursive
          ? makeDirectory(parent, true)
          : isDirectory(parent)
            ? Effect.void
            : fail("NotFound", "makeDirectory", p)
        return Effect.andThen(
          ensureParent,
          Effect.sync(() => MutableHashMap.set(entries, p, directory))
        )
      }
    })

  const readFile = (p: string) =>
    Option.match(get(p), {
      onNone: () => fail("NotFound", "readFile", p),
      onSome: (entry) =>
        P.isTagged(entry, "File") ? Effect.succeed(Uint8Array.from(entry.data)) : fail("BadResource", "readFile", p)
    })

  const writeFile = (p: string, data: Uint8Array) =>
    !isDirectory(path.dirname(p))
      ? fail("NotFound", "writeFile", p)
      : isDirectory(p)
        ? fail("BadResource", "writeFile", p)
        : Effect.sync(() => {
            MutableHashMap.set(entries, p, { _tag: "File", data: Uint8Array.from(data) })
          })

  return FileSystem.makeNoop({
    access: (p) => Effect.suspend(() => (Option.isSome(get(resolve(p))) ? Effect.void : fail("NotFound", "access", p))),
    exists: (p) => Effect.sync(() => MutableHashMap.has(entries, resolve(p))),
    makeDirectory: (p, options) => Effect.suspend(() => makeDirectory(resolve(p), options?.recursive ?? false)),
    readDirectory: (p) =>
      Effect.suspend(() => {
        const dir = resolve(p)
        return isDirectory(dir)
          ? Effect.succeed(
              pipe(
                Arr.fromIterable(MutableHashMap.keys(entries)),
                Arr.filter((key) => key !== dir && path.dirname(key) === dir),
                Arr.map((key) => path.basename(key))
              )
            )
          : fail("NotFound", "readDirectory", p)
      }),
    readFile: (p) => Effect.suspend(() => readFile(resolve(p))),
    readFileString: (p, encoding) =>
      Effect.flatMap(
        Effect.suspend(() => readFile(resolve(p))),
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
    writeFile: (p, data) => Effect.suspend(() => writeFile(resolve(p), data)),
    writeFileString: (p, text) => Effect.suspend(() => writeFile(resolve(p), new TextEncoder().encode(text)))
  })
}
