import { packageConfig } from "../../vite.package.ts"

// The Kotlin syntax check runs only when `KTFMT_JAR` names ktfmt's jar.
export default packageConfig({ testEnv: ["KTFMT_JAR"] })
