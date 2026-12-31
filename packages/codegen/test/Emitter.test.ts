import { assert, describe, layer } from "@effect/vitest"
import { Doc, Emitter, MemoryFileSystem, SourceFile } from "@thomasfosterau/effect-codegen"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"

const file = (path: string, ...lines: ReadonlyArray<string>) =>
  SourceFile.make({ path, content: Doc.join(Array.map(lines, Doc.text), Doc.hardline) })

const statuses = (emitted: ReadonlyArray<Emitter.Emitted>) => Array.map(emitted, ({ path, status }) => [path, status])

const reasonOf = <A, E extends { readonly reason: { readonly _tag: string } }>(effect: Effect.Effect<A, E>) =>
  Effect.map(Effect.flip(effect), (value) => value.reason._tag)

describe("Emitter", () => {
  layer(MemoryFileSystem.layer(), { buildPerTest: true })("into an empty file system", (it) => {
    it.effect("creates parent directories and writes each file", () =>
      Effect.gen(function* () {
        const emitted = yield* Emitter.emit([file("src/deep/nested/a.ts", "a"), file("b.ts", "b")], {
          directory: "/out"
        })
        assert.deepStrictEqual(statuses(emitted), [
          ["/out/src/deep/nested/a.ts", "Created"],
          ["/out/b.ts", "Created"]
        ])
        const fs = yield* FileSystem.FileSystem
        assert.strictEqual(yield* fs.readFileString("/out/src/deep/nested/a.ts"), "a\n")
        assert.strictEqual(yield* fs.readFileString("/out/b.ts"), "b\n")
        assert.deepStrictEqual(yield* fs.readDirectory("/out/src/deep"), ["nested"])
      })
    )

    it.effect("resolves paths against the working directory by default", () =>
      Effect.gen(function* () {
        const emitted = yield* Emitter.emit([file("a.ts", "a")])
        assert.strictEqual(emitted[0]?.path, `${process.cwd()}/a.ts`)
      })
    )

    it.effect("rejects two files with the same path before writing either", () =>
      Effect.gen(function* () {
        const error = yield* Emitter.emit([file("a.ts", "1"), file("b.ts"), file("./x/../a.ts", "2")], {
          directory: "/out"
        }).pipe(Effect.flip)
        assert.deepStrictEqual(error, new Emitter.DuplicatePathError({ path: "/out/a.ts" }))
        assert.isFalse(yield* (yield* FileSystem.FileSystem).exists("/out"))
      })
    )

    it.effect.each(["../escape.ts", "/etc/passwd"])("rejects %s, which is outside the directory", (path) =>
      Effect.gen(function* () {
        const error = yield* Emitter.emit([file(path, "x")], { directory: "/out" }).pipe(Effect.flip)
        assert.deepStrictEqual(error, new Emitter.OutsideDirectoryError({ path, directory: "/out" }))
      })
    )
  })

  layer(MemoryFileSystem.layer({ "/out/same.ts": "same\n", "/out/changed.ts": "old\n", "/out/blocked": "a file" }), {
    buildPerTest: true
  })("into a file system with existing files", (it) => {
    it.effect("skips files whose text is unchanged and rewrites the rest", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const writes: Array<string> = []
        const spy = FileSystem.FileSystem.of({
          ...fs,
          writeFileString: (path, data, options) =>
            Effect.andThen(
              Effect.sync(() => writes.push(path)),
              fs.writeFileString(path, data, options)
            )
        })
        const emitted = yield* Emitter.emit(
          [file("same.ts", "same"), file("changed.ts", "new"), file("new.ts", "new")],
          { directory: "/out" }
        ).pipe(Effect.provideService(FileSystem.FileSystem, spy))
        assert.deepStrictEqual(statuses(emitted), [
          ["/out/same.ts", "Unchanged"],
          ["/out/changed.ts", "Updated"],
          ["/out/new.ts", "Created"]
        ])
        assert.deepStrictEqual(writes, ["/out/changed.ts", "/out/new.ts"])
        assert.strictEqual(yield* fs.readFileString("/out/changed.ts"), "new\n")
      })
    )

    it.effect("reports changes without writing on a dry run", () =>
      Effect.gen(function* () {
        const emitted = yield* Emitter.emit([file("a/b.ts", "b"), file("changed.ts", "new")], {
          directory: "/out",
          dryRun: true
        })
        assert.deepStrictEqual(statuses(emitted), [
          ["/out/a/b.ts", "Created"],
          ["/out/changed.ts", "Updated"]
        ])
        const fs = yield* FileSystem.FileSystem
        assert.isFalse(yield* fs.exists("/out/a"))
        assert.strictEqual(yield* fs.readFileString("/out/changed.ts"), "old\n")
      })
    )

    it.effect("fails with a typed error when a file can't be written", () =>
      Effect.gen(function* () {
        const error = yield* Emitter.emit([file("blocked/b.ts", "b")], { directory: "/out" }).pipe(Effect.flip)
        assert.instanceOf(error, Emitter.WriteError)
        assert.strictEqual(error.path, "/out/blocked/b.ts")
        assert.strictEqual(error.cause.reason._tag, "AlreadyExists")
      })
    )
  })
})

layer(MemoryFileSystem.layer(), { buildPerTest: true })("MemoryFileSystem", (it) => {
  it.effect("follows the file system's rules for directories and files", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      assert.strictEqual(yield* reasonOf(fs.makeDirectory("/a/b")), "NotFound")
      yield* fs.makeDirectory("/a")
      assert.strictEqual(yield* reasonOf(fs.makeDirectory("/a")), "AlreadyExists")
      yield* fs.makeDirectory("/a", { recursive: true })
      assert.strictEqual(yield* reasonOf(fs.writeFileString("/missing/f", "x")), "NotFound")
      assert.strictEqual(yield* reasonOf(fs.writeFileString("/a", "x")), "BadResource")
      assert.strictEqual(yield* reasonOf(fs.readFileString("/a")), "BadResource")
      assert.strictEqual(yield* reasonOf(fs.readFileString("/a/f")), "NotFound")
      yield* fs.writeFileString("a/f", "relative to /")
      assert.strictEqual(yield* fs.readFileString("/a/f"), "relative to /")
      assert.deepStrictEqual(yield* fs.readDirectory("/"), ["a"])
    })
  )
})
