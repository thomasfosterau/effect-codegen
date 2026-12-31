// Checks printed source is syntactically valid Kotlin by parsing it with
// ktfmt (https://github.com/facebook/ktfmt), which uses the Kotlin
// compiler's parser and resolves nothing, so code calling unknown libraries
// still checks. Point `KTFMT_JAR` at ktfmt's `-with-dependencies` jar; without
// it the check skips the test locally and fails in CI.
import type { TestContext } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"

/**
 * The files that didn't parse, each with its errors as
 * `line:column: message`.
 */
class KotlinSyntaxError extends Schema.TaggedError<KotlinSyntaxError>()("KotlinSyntaxError", {
  errors: Schema.Record(Schema.String, Schema.Array(Schema.String))
}) {
  override get message(): string {
    return Record.collect(this.errors, (file, errors) => `${file}:\n  ${errors.join("\n  ")}`).join("\n")
  }
}

/** ktfmt couldn't run, or failed for a reason other than a syntax error. */
class KtfmtError extends Schema.TaggedError<KtfmtError>()("KtfmtError", {
  message: Schema.String
}) {}

const errorLine = /^(?<file>[^:]+\.kts?):(?<line>\d+):(?<column>\d+): error: (?<message>.*)$/

const parseErrors = (stderr: string): Record<string, Array<string>> =>
  Array.reduce(stderr.split(/\r?\n/), Record.empty<string, Array<string>>(), (errors, line) => {
    const groups = errorLine.exec(line)?.groups
    if (groups === undefined) {
      return errors
    }
    const file = groups["file"] ?? ""
    return {
      ...errors,
      [file]: [...(errors[file] ?? []), `${groups["line"]}:${groups["column"]}: ${groups["message"]}`]
    }
  })

const ktfmt = (jar: string, sources: Record<string, string>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "kotlin-syntax-" })
    yield* Effect.forEach(
      Record.toEntries(sources),
      ([name, source]) => fs.writeFileString(path.join(dir, name), source),
      {
        concurrency: "unbounded"
      }
    )
    // `--dry-run` only reports: it writes nothing and exits 1 on a syntax error.
    const handle = yield* ChildProcess.make("java", ["-jar", jar, "--dry-run", ...Record.keys(sources)], { cwd: dir })
    const [stderr, exitCode] = yield* Effect.all(
      [handle.stderr.pipe(Stream.decodeText(), Stream.mkString), handle.exitCode],
      { concurrency: 2 }
    )
    const errors = parseErrors(stderr)
    return yield* !Record.isEmptyRecord(errors)
      ? Effect.fail(new KotlinSyntaxError({ errors }))
      : exitCode === 0
        ? Effect.void
        : Effect.fail(new KtfmtError({ message: `ktfmt exited with ${exitCode}:\n${stderr}` }))
  }).pipe(Effect.scoped)

/**
 * Parses each source, keyed by a file name such as `"literals.kt"`, failing
 * with the syntax errors found. Skips the test when ktfmt isn't set up,
 * unless running in CI. Needs `NodeServices.layer`.
 */
export const check = (ctx: TestContext, sources: Record<string, string>) =>
  Effect.gen(function* () {
    const jar = yield* Config.option(Config.NonEmptyString("KTFMT_JAR"))
    if (Option.isSome(jar)) {
      return yield* ktfmt(jar.value, sources)
    }
    const ci = yield* Config.option(Config.String("CI"))
    return yield* Option.isSome(ci)
      ? Effect.fail(new KtfmtError({ message: "KTFMT_JAR is not set: CI must install ktfmt so the syntax check runs" }))
      : Effect.sync(() => ctx.skip("KTFMT_JAR is not set"))
  })

/**
 * A timeout for tests that run {@link check}: each starts a JVM, and several
 * start at once when the suites run concurrently.
 */
export const timeout = 60_000
