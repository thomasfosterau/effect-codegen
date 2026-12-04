// Validates printed modules with wabt's `wat2wasm`, compiled to WebAssembly, so tests and CI need no native tool.
import * as Result from "effect/Result"
import wabt from "wabt"

const tools = await wabt()

/** The post-MVP features wabt should accept, beyond its defaults. */
export type Features = Parameters<typeof tools.parseWat>[2]

/**
 * Parses, resolves and validates `text` with wabt. Without extra features,
 * also checks that the binary it assembles to passes the host's
 * `WebAssembly.validate`; with them, the Node.js running the tests may not
 * support the proposals they enable.
 * Returns `"valid"`, or wabt's diagnostics so a failing test shows them.
 */
export const validate = (text: string, features?: Features): string =>
  Result.match(Result.try({ try: () => tools.parseWat("test.wat", text, features), catch: String }), {
    onFailure: (error) => error,
    onSuccess: (module) => {
      const checked = Result.try({
        try: () => {
          module.resolveNames()
          module.validate()
          return new Uint8Array(module.toBinary({}).buffer)
        },
        catch: String
      })
      module.destroy()
      return Result.match(checked, {
        onFailure: (error) => error,
        onSuccess: (binary) =>
          features !== undefined || WebAssembly.validate(binary) ? "valid" : "the host rejected the binary"
      })
    }
  })
