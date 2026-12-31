// Runs JavaScript with Node.js, the runtime the tests already run on. Tests
// provide `NodeServices.layer`.
import { assert } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Stream from "effect/Stream"

/** Runs `source` as an ES module and returns what it prints, failing the test if it exits with an error. */
export const run = (source: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "codegen-typescript-" })
      const file = path.join(dir, "main.mjs")
      yield* fs.writeFileString(file, source)
      const handle = yield* ChildProcess.make("node", [file])
      const output = yield* handle.all.pipe(Stream.decodeText(), Stream.mkString)
      const exitCode = yield* handle.exitCode

      assert.strictEqual(exitCode, 0, `${output}\n${source}`)
      return output
    })
  ).pipe(Effect.orDie)
