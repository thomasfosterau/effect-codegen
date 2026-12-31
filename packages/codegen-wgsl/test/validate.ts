// Validates printed WGSL with naga (the `naga-cli` crate), which CI installs.
// Locally, validation is skipped when naga isn't found, unless `CI` is set.
import { spawnSync } from "node:child_process"
import * as Array from "effect/Array"
import * as Option from "effect/Option"

const runs = (command: string): boolean => spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0

const naga = Array.findFirst(
  [process.env["NAGA"] ?? "", "naga", `${process.env["HOME"] ?? ""}/.cargo/bin/naga`],
  (command) => command !== "" && runs(command)
)

if (Option.isNone(naga) && process.env["CI"] !== undefined) {
  throw new Error("naga is required in CI: install it with `cargo install naga-cli`")
}

/** Whether printed shaders can be validated here. */
export const hasValidator = Option.isSome(naga)

/**
 * Validates whole WGSL modules, returning naga's report, with the source, for
 * each invalid one.
 */
export const invalid = (modules: ReadonlyArray<string>): ReadonlyArray<string> =>
  Option.match(naga, {
    onNone: () => [],
    onSome: (command) =>
      Array.flatMap(modules, (source) => {
        const result = spawnSync(command, ["--stdin-file-path", "shader.wgsl"], {
          input: source,
          env: { ...process.env, NO_COLOR: "1" }
        })
        return result.status === 0 ? [] : [`${result.stderr.toString()}\n--- source ---\n${source}`]
      })
  })
