// Runs a command without blocking the event loop, so other tests keep their
// timers while a slow compile runs.
import { spawn, spawnSync } from "node:child_process"

export interface Output {
  readonly status: number
  readonly stdout: Buffer
  readonly stderr: string
}

/** Whether `command --version` runs. */
export const installed = (command: string): boolean => spawnSync(command, ["--version"]).status === 0

/** Runs `command` with `input` on stdin. */
export const run = (command: string, args: ReadonlyArray<string>, input = ""): Promise<Output> =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args)
    const stdout: Array<Buffer> = []
    const stderr: Array<Buffer> = []
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk))
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk))
    child.on("error", reject)
    // A program that exits without reading its input closes the pipe early;
    // its exit status, not the write, says whether it ran.
    child.stdin.on("error", () => {})
    child.on("close", (status) =>
      resolve({ status: status ?? -1, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString("utf8") })
    )
    child.stdin.end(input)
  })

/** Options for a suite that runs the toolchain: compiles are slow on CI runners. */
export const toolchainSuite = { timeout: 120_000 }
