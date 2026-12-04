import { mergeConfig } from "vite-plus"
import { packageConfig } from "../../vite.package.ts"

// The compiler checks run only when `CSHARP_CHECKER` names the built Roslyn
// checker, and each starts a .NET process, several at once.
export default mergeConfig(packageConfig({ testEnv: ["CSHARP_CHECKER", "CSHARP_CHECK"] }), {
  test: { testTimeout: 120_000 }
})
