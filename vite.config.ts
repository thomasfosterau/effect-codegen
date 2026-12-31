import { recommended } from "@effect/tsgo/oxlint-presets"
import effect from "@enfect/oxlint"
import { defineConfig } from "vite-plus"

const ignored = ["**/dist/**", "**/build/**", "**/coverage/**", "**/*.tsbuildinfo"]

// Every package's `dist/`, which the release publishes.
const buildAll = ["", "-abstract", "-csharp", "-kotlin", "-rust", "-swift", "-typescript", "-wasm", "-wgsl"].map(
  (suffix) => `@thomasfosterau/effect-codegen${suffix}#build`
)

export default defineConfig({
  // Format with fixes, lint without: a type-aware autofix at commit time would
  // make the commit differ from the tree that was verified.
  staged: {
    "*.{js,ts,tsx,mjs,json,md,yaml,yml}": [
      "vp check --fix --no-lint",
      "vp check --no-fmt --no-error-on-unmatched-pattern"
    ]
  },
  fmt: {
    semi: false,
    singleQuote: false,
    trailingComma: "none",
    printWidth: 120,
    arrowParens: "always",
    ignorePatterns: [...ignored, "**/CHANGELOG.md", "pnpm-lock.yaml"],
    overrides: [
      {
        files: ["**/*.md"],
        options: {
          proseWrap: "preserve"
        }
      }
    ]
  },
  lint: {
    ignorePatterns: [...ignored, "**/node_modules/**"],
    extends: [recommended, effect.configs.recommended],
    plugins: ["eslint", "typescript", "unicorn", "oxc", "import", "promise", "vitest", "jsdoc"],
    categories: {
      correctness: "error",
      suspicious: "error",
      perf: "error"
    },
    rules: {
      "eslint/no-console": "error",
      "import/no-cycle": "error",
      "typescript/consistent-type-imports": "error",
      "typescript/no-explicit-any": "off",
      "jsdoc/check-tag-names": ["error", { definedTags: ["since", "category"] }],
      // `_tag` is the discriminant of every Effect tagged value and error.
      "eslint/no-underscore-dangle": ["error", { allow: ["_tag"] }],
      "eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "vite-plus/prefer-vite-plus-imports": "error"
    },
    overrides: [
      // `Identifier.make` and `Ident.make` validate a name into a value; neither
      // is a service, and the rule matches the `make` name alone.
      {
        files: [
          "packages/codegen-csharp/src/Lowering.ts",
          "packages/codegen-rust/src/Lowering.ts",
          "packages/codegen-swift/src/Lowering.ts",
          "packages/codegen-typescript/src/EffectCodegen.ts",
          "packages/codegen-typescript/src/Lowering.ts",
          "packages/codegen-wgsl/src/internal/builder/core.ts"
        ],
        rules: { "effect/no-service-constructor-imports": "off" }
      },
      {
        files: ["**/{test,examples,scripts}/**"],
        rules: {
          "eslint/no-console": "off"
        }
      },
      {
        // The WGSL tests' validator runs the naga CLI. effect has no Node
        // process spawner without @effect/platform-node, and the check that
        // CI has naga runs at import time, outside any Effect.
        files: ["packages/codegen-wgsl/test/validate.ts"],
        rules: {
          "effect/use-command-executor-service": "off",
          "effect/avoid-process-env": "off",
          "effect/avoid-untagged-errors": "off"
        }
      },
      {
        // The WGSL builder types expressions at the type level (`Expr<T>`)
        // over one runtime class; its assertions are where the two meet, and
        // the callable type constructors widen through `unknown`.
        files: ["packages/codegen-wgsl/src/internal/builder/**", "packages/codegen-wgsl/src/Builder.ts"],
        rules: {
          "effect/require-safety-comment-for-type-assertion": "off",
          "effect/casting-awareness": "off",
          "typescript/no-unsafe-type-assertion": "off",
          "effect/no-chained-type-assertions": "off",
          "effect/avoid-any": "off"
        }
      },
      {
        // Kernels take their dtypes and shapes as data, as effect-ext's
        // `Kernel` gives them: `shape` is an array's dimensions there, and an
        // optional `axis` is absent rather than an `Option`.
        files: [
          "packages/codegen-wgsl/src/Kernel.ts",
          "packages/codegen-wgsl/src/WebGpuBackend.ts",
          "packages/codegen-wgsl/src/internal/kernels/**",
          "packages/codegen-wgsl/test/Kernel.test.ts",
          "packages/codegen-wgsl/test/WebGpuBackend.test.ts"
        ],
        rules: {
          "effect/no-shape-in-symbol-names": "off"
        }
      },
      {
        files: ["packages/codegen-wgsl/src/internal/kernels/model.ts"],
        rules: {
          "effect/prefer-option-over-null": "off"
        }
      },
      {
        // A kernel picks its WGSL types from dtypes at run time, so it uses
        // the builder untyped.
        files: ["packages/codegen-wgsl/src/internal/kernels/emit.ts"],
        rules: {
          "effect/avoid-any": "off",
          "effect/no-known-value-widening": "off",
          "typescript/no-unsafe-type-assertion": "off"
        }
      },
      {
        // Xpbd mirrors effect-physics's world structurally, whose joints and
        // drives leave optional fields absent; packing runs over every body
        // each frame, so it loops over typed arrays.
        files: ["packages/codegen-wgsl/src/Xpbd.ts", "packages/codegen-wgsl/test/Xpbd.test.ts"],
        rules: {
          "effect/prefer-option-over-null": "off",
          "effect/imperative-loops": "off"
        }
      },
      {
        // The Builder suite mixes naga checks, which await a child process,
        // with snapshot tests, so snapshots take `expect` from the context.
        files: ["packages/codegen-wgsl/test/Builder.test.ts"],
        rules: {
          "vitest/no-standalone-expect": "off"
        }
      },
      {
        // The Doc layout engine runs over an explicit, mutable work stack so
        // document depth never reaches the call stack, and its per-node
        // dispatch indexes a handler table by `_tag`.
        files: ["packages/codegen/src/internal/layout.ts"],
        rules: {
          "effect/imperative-loops": "off",
          "effect/prefer-array-match": "off",
          "effect/prefer-option-over-null": "off",
          "effect/avoid-native-object-helpers": "off",
          "effect/casting-awareness": "off",
          "typescript/no-unsafe-type-assertion": "off",
          // `remaining` changes inside the handlers the loop calls.
          "eslint/no-unmodified-loop-condition": "off"
        }
      },
      {
        // The Rust suites mix toolchain checks, which await a child process,
        // with snapshot tests, so the snapshots take `expect` from the test
        // context: concurrent tests can't snapshot through the global one.
        files: ["packages/codegen-rust/test/**"],
        rules: {
          "vitest/expect-expect": [
            "error",
            { assertFunctionNames: ["expect", "ctx.expect", "expectTypeOf", "assert", "assertType"] }
          ]
        }
      },
      {
        // Test helpers that run the Rust toolchain on printed source, outside
        // any Effect: a suite checks for the tool at load so it can skip, and
        // Effect has no process spawner without a platform package.
        files: ["packages/codegen-rust/test/support/**"],
        rules: {
          "effect/use-command-executor-service": "off",
          "effect/use-filesystem-service": "off",
          "effect/use-temp-file-scoped": "off",
          "effect/use-path-service": "off",
          "effect/avoid-process-env": "off",
          "effect/avoid-untagged-errors": "off",
          "effect/avoid-try-catch": "off"
        }
      }
    ],
    // tsrs types a file with its nearest tsconfig.json, so each package's
    // `test/tsconfig.json` extends the root one to get its `paths`.
    // `typeCheck` is off: tsrs's type check reports the Effect language
    // service's warnings, which the `effecttsgo/*` rules already report, as
    // errors.
    // `vp run check` stays the type gate.
    options: {
      typeAware: true,
      typeCheck: false
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin"
      }
    ]
  },
  run: {
    tasks: {
      // The whole gate, in CI's order, stopping at the first failure.
      ci: {
        command: "vp check && vp run check && vp run -r test:unit && vp run -r build && pnpm audit --audit-level high",
        cache: false
      },
      // The `latest` CI leg: only what runs on Node, so the Node-independent
      // gates run once (create's docs/testing.md).
      "ci:node": {
        command: "vp run -r test:unit && vp run -r build",
        cache: false
      },
      // The type gate: every package's `src` (project references) plus the
      // suites and configs, under the Effect-patched native `tsc`.
      check: {
        command: "tsc -b tsconfig.json",
        cache: false
      },
      // Writes coverage/coverage-final.json, which `fallow audit` reads for
      // CRAP scores.
      "test:coverage": {
        command: "vp test run --coverage",
        cache: false
      },
      // Run by the pre-commit hook after `vp staged`.
      "fallow:audit": {
        command: "vp exec fallow audit --base origin/trunk --quiet",
        dependsOn: ["test:coverage"],
        cache: false
      },
      fallow: {
        command: "vp exec fallow --summary",
        cache: false
      },
      // Run by the Release workflow's version job: bumps versions and writes changelogs.
      "changeset:version": {
        command: "changeset version && vp fmt && vp install --lockfile-only",
        cache: false
      },
      // The Release workflow's publish script, after every package's build:
      // pnpm publishes each public package whose version is not on npm yet, in
      // dependency order, under OIDC trusted publishing; then `changeset
      // git-tag` tags each version not tagged yet and reports the new tags to
      // `changesets/action` through `CHANGESETS_OUTPUT`, which pushes them and
      // creates the GitHub releases. A failed publish stops before tagging.
      release: {
        command: ["vp pm publish -r --access public --no-git-checks -- --ignore-scripts", "changeset git-tag"],
        dependsOn: buildAll,
        cache: false
      },
      // What `release` would publish, without publishing or tagging.
      "release:dry-run": {
        command: "vp pm publish -r --access public --dry-run --no-git-checks -- --ignore-scripts",
        dependsOn: buildAll,
        cache: false
      }
    }
  },
  test: {
    // Each package's own vite.config.ts is a vitest project.
    projects: ["packages/*/vite.config.ts"],
    passWithNoTests: true,
    coverage: {
      provider: "istanbul",
      reporter: ["text-summary", "json-summary", "json", "html"],
      reportsDirectory: "./coverage",
      include: ["packages/*/src/**/*.ts"],
      exclude: ["**/*.d.ts"]
    }
  }
})
