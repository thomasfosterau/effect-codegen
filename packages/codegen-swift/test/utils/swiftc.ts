/**
 * Checks printed Swift with the Swift compiler. Without `swiftc` on the PATH
 * the checks pass vacuously, unless `SWIFT_SYNTAX_CHECK=required` (as in CI),
 * which makes a missing compiler a failure. Tests provide `NodeServices.layer`.
 */
import { assert } from "@effect/vitest"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Stream from "effect/Stream"

const swiftc = Config.String("SWIFTC").pipe(Config.withDefault("swiftc"))
const required = Config.Literal("required", "SWIFT_SYNTAX_CHECK").pipe(Config.option)

// Runs a command, returning its exit code and its stdout and stderr together.
const exec = (command: string, args: ReadonlyArray<string>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* ChildProcess.make(command, args)
      const output = yield* handle.all.pipe(Stream.decodeText(), Stream.mkString)
      const exitCode = yield* handle.exitCode

      return { exitCode, output }
    })
  )

/**
 * Whether the compiler can run. When it can't and the check is required,
 * fails instead.
 */
const available = Effect.fn("available")(function* () {
  const compiler = yield* swiftc
  const found = yield* exec(compiler, ["--version"]).pipe(
    Effect.as(true),
    Effect.catchTag("PlatformError", () => Effect.succeed(false))
  )
  if (!found && Option.isSome(yield* required)) {
    return yield* Effect.die(`SWIFT_SYNTAX_CHECK=required, but ${compiler} can't be run`)
  }

  return found
})

// Writes `source` as `main.swift` in a fresh directory, which `f` gets.
const withMain = <A, E, R>(source: string, transform: (dir: string, file: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "codegen-swift-" })
      const file = path.join(dir, "main.swift")
      yield* fs.writeFileString(file, source)
      return yield* transform(dir, file)
    })
  )

const whenAvailable = <E, R>(check: Effect.Effect<void, E, R>) =>
  Effect.flatMap(available(), (found) => (found ? check : Effect.void))

/**
 * Asserts that `swiftc -parse` accepts `source` as a `main.swift`, so
 * top-level statements are allowed.
 */
export const expectParses = (source: string) =>
  whenAvailable(
    withMain(source, (_, file) =>
      Effect.flatMap(swiftc, (compiler) => exec(compiler, ["-parse", file])).pipe(
        Effect.map(({ exitCode, output }) => assert.strictEqual(exitCode, 0, `${output}\n${source}`))
      )
    )
  ).pipe(Effect.orDie)

/**
 * Compiles and runs `source` as a `main.swift`, asserting that it prints
 * `expected`.
 */
export const expectOutput = (source: string, expected: string) =>
  whenAvailable(
    withMain(source, (dir, file) =>
      Effect.gen(function* () {
        const path = yield* Path.Path
        const binary = path.join(dir, "main")
        const compiled = yield* exec(yield* swiftc, ["-o", binary, file])
        assert.strictEqual(compiled.exitCode, 0, `${compiled.output}\n${source}`)
        const ran = yield* exec(binary, [])
        assert.strictEqual(ran.output, expected)
      })
    )
  ).pipe(Effect.orDie)
