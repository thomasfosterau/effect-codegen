// Compiles and runs a Rust program that writes each given expression's bytes,
// so tests can check a printed literal reads back as the value it was made
// from. Like the rustfmt check, suites using this skip without rustc locally.
import { describe } from "@effect/vitest"
import * as Option from "effect/Option"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { installed, run, toolchainSuite } from "./process.ts"

const available = installed("rustc")

if (!available && process.env["CI"] !== undefined) {
  throw new Error("rustc is required in CI")
}

/** `describe`, skipped when rustc isn't installed. */
export const describeRustc = (name: string, suite: () => void) =>
  (available ? describe : describe.skip)(name, toolchainSuite, suite)

// Each value is written as a little-endian u32 length and then its bytes.
const split = (output: Buffer, offset: number): ReadonlyArray<Uint8Array> => {
  if (offset >= output.length) return []
  const end = offset + 4 + output.readUInt32LE(offset)
  return [new Uint8Array(output.subarray(offset + 4, end)), ...split(output, end)]
}

/**
 * Runs a program printing each of `exprs` (Rust expressions of type `&[u8]`)
 * and returns their bytes, in order.
 */
export const evaluateBytes = async (exprs: ReadonlyArray<string>): Promise<ReadonlyArray<Uint8Array>> => {
  const writes = exprs.map((expr) => `  emit(&mut out, ${expr});`).join("\n")
  const program = `use std::io::Write;
fn emit(out: &mut impl Write, bytes: &[u8]) {
    out.write_all(&(bytes.len() as u32).to_le_bytes()).unwrap();
    out.write_all(bytes).unwrap();
}
fn main() {
  let mut out = std::io::stdout().lock();
${writes}
}
`
  const dir = mkdtempSync(join(tmpdir(), "codegen-rust-"))
  try {
    const binary = join(dir, "main")
    const compiled = await run("rustc", ["--edition", "2024", "-o", binary, "-"], program)
    if (compiled.status !== 0) throw new Error(compiled.stderr)
    return split((await run(binary, [])).stdout, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Type-checks `source` as a Rust 2024 library crate, returning rustc's
 * errors if it doesn't compile.
 */
export const compileErrors = async (source: string): Promise<Option.Option<string>> => {
  const dir = mkdtempSync(join(tmpdir(), "codegen-rust-"))
  try {
    const result = await run(
      "rustc",
      ["--edition", "2024", "--crate-type", "lib", "--emit", "metadata", "--out-dir", dir, "-"],
      source
    )
    return result.status === 0 ? Option.none() : Option.some(result.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
