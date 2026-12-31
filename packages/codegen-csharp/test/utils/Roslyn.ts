/**
 * Checks printed C# with Roslyn, through the checker in `test/roslyn`. Build
 * it with `dotnet build test/roslyn -o <dir>` and point `CSHARP_CHECKER` at
 * `<dir>/Checker.dll`; without it the checks skip their test, unless
 * `CSHARP_CHECK=required` (as in CI), which makes them fail. Tests provide
 * `NodeServices.layer`.
 */
import { assert } from "@effect/vitest"
import type { TestContext } from "@effect/vitest"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Record from "effect/Record"
import * as Stream from "effect/Stream"

const checker = Config.option(Config.NonEmptyString("CSHARP_CHECKER"))
const dotnet = Config.String("DOTNET").pipe(Config.withDefault("dotnet"))
const required = Config.option(Config.Literal("required", "CSHARP_CHECK"))

/** What the checker does with the files: see `test/roslyn/Program.cs`. */
type Mode = "parse" | "library" | "run"

/** Source files keyed by name, or one source, which becomes `Program.cs`. */
export type Sources = string | Readonly<Record<string, string>>

const files = (sources: Sources): Readonly<Record<string, string>> =>
  Predicate.isString(sources) ? { "Program.cs": sources } : sources

const run = (dll: string, mode: Mode, sources: Readonly<Record<string, string>>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "codegen-csharp-" })
      const names = Record.keys(sources)
      yield* Effect.forEach(names, (name) => fs.writeFileString(path.join(dir, name), sources[name] ?? ""), {
        concurrency: "unbounded"
      })
      const handle = yield* ChildProcess.make(yield* dotnet, [dll, mode, ...names], { cwd: dir })
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
          handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
          handle.exitCode
        ],
        { concurrency: 3 }
      )

      return { stdout, stderr, exitCode }
    })
  )

// Runs the checker, or skips the test when it isn't built and isn't required.
const check = (ctx: TestContext, mode: Mode, sources: Sources) =>
  Effect.gen(function* () {
    const dll = yield* checker
    if (Option.isNone(dll)) {
      return Option.isSome(yield* required)
        ? yield* Effect.die("CSHARP_CHECK=required, but CSHARP_CHECKER is not set")
        : yield* Effect.sync(() => ctx.skip("CSHARP_CHECKER is not set"))
    }
    const all = files(sources)
    const result = yield* run(dll.value, mode, all)

    const listing = Record.collect(all, (name, source) => `--- ${name}\n${source}`).join("\n")
    assert.strictEqual(result.exitCode, 0, `${result.stderr}\n${listing}`)
    return result.stdout
  }).pipe(Effect.orDie)

/** Asserts that every source parses, with no syntax errors. */
export const expectParses = (ctx: TestContext, sources: Sources) => Effect.asVoid(check(ctx, "parse", sources))

/** Asserts that the sources compile together as a library, with no errors. */
export const expectCompiles = (ctx: TestContext, sources: Sources) => Effect.asVoid(check(ctx, "library", sources))

/** Compiles the sources as a program and runs it, asserting what it prints. */
export const expectOutput = (ctx: TestContext, sources: Sources, expected: string) =>
  Effect.map(check(ctx, "run", sources), (stdout) => assert.strictEqual(stdout, expected))
