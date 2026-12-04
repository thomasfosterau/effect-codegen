// Checks printed Rust with rustfmt's parser (rustc's own). rustfmt only
// reformats, so a zero exit status means the source parsed. CI installs
// rustfmt; locally, suites using this skip when it is missing.
import { describe } from "@effect/vitest"
import * as Option from "effect/Option"
import { spawnSync } from "node:child_process"

const available = spawnSync("rustfmt", ["--version"]).status === 0

if (!available && process.env["CI"] !== undefined) {
  throw new Error("rustfmt is required in CI: install it with `rustup component add rustfmt`")
}

/** `describe`, skipped when rustfmt isn't installed. */
export const describeRust = available ? describe : describe.skip

/**
 * Parses `source` as a Rust 2024 file, returning rustfmt's errors if it
 * doesn't parse.
 */
export const parseErrors = (source: string): Option.Option<string> => {
  const result = spawnSync("rustfmt", ["--edition", "2024", "--emit", "stdout"], { input: source, encoding: "utf8" })
  return result.status === 0 ? Option.none() : Option.some(result.stderr)
}
