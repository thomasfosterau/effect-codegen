import { mergeConfig } from "vite-plus"
import { packageConfig } from "../../vite.package.ts"

// The syntax checks start `swiftc`, which takes seconds per run when tests run
// in parallel, and the round trip compiles a program.
export default mergeConfig(packageConfig(), { test: { testTimeout: 120_000 } })
