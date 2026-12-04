// Validates printed modules with wabt's `wat2wasm`, compiled to WebAssembly, so tests and CI need no native tool.
import * as Result from "effect/Result"
import wabt from "wabt"

const tools = await wabt()

/** The post-MVP features wabt should accept, beyond its defaults. */
export type Features = Parameters<typeof tools.parseWat>[2]

/**
 * Parses, resolves and validates `text` with wabt and assembles it to a
 * binary module, or fails with wabt's diagnostics.
 */
export const assemble = (text: string, features?: Features): Result.Result<Uint8Array<ArrayBuffer>, string> =>
  Result.flatMap(Result.try({ try: () => tools.parseWat("test.wat", text, features), catch: String }), (module) => {
    const binary = Result.try({
      try: () => {
        module.resolveNames()
        module.validate()
        return new Uint8Array(module.toBinary({}).buffer)
      },
      catch: String
    })
    module.destroy()
    return binary
  })

/**
 * Like {@link assemble}, and without extra features also checks that the host
 * accepts the binary (with them, the Node.js running the tests may not
 * support the proposals they enable). Returns `"valid"`, or the diagnostics
 * so a failing test shows them.
 */
export const validate = (text: string, features?: Features): string =>
  Result.match(assemble(text, features), {
    onFailure: (error) => error,
    onSuccess: (binary) =>
      features !== undefined || WebAssembly.validate(binary) ? "valid" : "the host rejected the binary"
  })
