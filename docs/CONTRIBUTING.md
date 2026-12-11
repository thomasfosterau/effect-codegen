# Contributing

Read the [README](../README.md) first. Agents should also read [AGENTS.md](../AGENTS.md).

## Workflow

- Branch off the default branch (`trunk`) and open a pull request into it; never commit to it directly. Open a draft PR as soon as you start, so others can see the work.
- It is your job to get the PR green, reviewed and free of conflicts. Rebase rather than merging the default branch in; PRs are squash-merged with a conventional prefix (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`).
- Found something out of scope? File an issue and carry on. Keep issue bodies evergreen: update the body with context, rationale and the proposed fix rather than appending comments.
- Dependabot keeps dependencies current; update one by hand only when your change needs it or Dependabot can't (below).

## Toolchain

[Vite+](https://viteplus.dev) (`vp`) manages Node.js, pnpm and every tool: `vp exec <bin>` instead of `npx`, `vp run <task>` for the tasks in `vite.config.ts`. `vp install` installs dependencies, the git hooks and the `prepare` step that patches the native `tsc` and `oxlint` with `@effect/tsgo`. Run the project's own `vp` (`node_modules/.bin/vp`) once installed: a global one at another version runs a second copy of Vitest.

| Command                | What it does                                                               |
| ---------------------- | -------------------------------------------------------------------------- |
| `vp check`             | Format and lint (Oxfmt, Oxlint with the Effect presets; type-aware)        |
| `vp run check`         | The type gate: `tsc -b` with the Effect-patched native `tsc`               |
| `vp run -r test:unit`  | Every package's suite; `vp test run <file>` inside a package runs one file |
| `vp run -r build`      | `vp pack` to each package's `dist/`                                        |
| `vp run ci`            | Everything CI runs, in order, stopping at the first failure                |
| `vp run test:coverage` | Every suite under one Istanbul map, read by the Fallow audit               |
| `vp run fallow`        | The full Fallow report: dead code, duplication, complexity                 |

The pre-commit hook runs `vp staged` (format and lint the staged files) and then `vp run fallow:audit`. [Fallow](https://docs.fallow.tools) reports dead code, duplication, complexity and the package boundaries in `.fallowrc.json`, failing only on findings your change introduces. Treat it as advice, not dogma; CI doesn't run it.

### Dependencies

Dependabot ([dependabot.yml](../.github/dependabot.yml)) opens updates weekly, on Wednesday morning Melbourne time: `effect` and `@effect/*` in one PR, and every other development dependency in the single `toolchain` group. Security updates skip the schedule and open as soon as an advisory lands. Vite+ selects Node.js from `.node-version` and pnpm from `packageManager`; pnpm's own switching is off (`runtimeOnFail` / `pmOnFail`).

Every version lives in the `pnpm-workspace.yaml` catalog (`catalogMode: strict`); `package.json` files use `catalog:`, `catalog:peers` or `workspace:^` only. After editing the catalog, run `vp install` and commit `pnpm-lock.yaml`. Dependabot can't move these lockstep sets, so move them in a PR from a new branch:

- `vite` (an npm alias) and `vitest` equal what `vite-plus` depends on (`npm view vite-plus@<version> dependencies`), and `@vitest/coverage-istanbul` equals that `vitest`.
- `@effect/tsgo`, `@typescript/native` (an npm alias) and vite-plus's oxlint must be a combination the `components` table in `node_modules/@effect/tsgo/dist/effect-tsgo.cjs` supports, or `vp install` fails.

### Adding a package

Give it a `vite.config.ts` calling `packageConfig()` from `vite.package.ts`, a `package.json` modelled on `packages/codegen`'s (`effect` as a `catalog:peers` peer, never a dependency), a `tsconfig.json` referencing its workspace dependencies, an entry in `tsconfig.packages.json` and path aliases in `tsconfig.json`, a `test/tsconfig.json` extending the root `tsconfig.json` (so type-aware lint sees the `paths`), and a zone and rule in `.fallowrc.json`.

## Before you push

Run `vp run ci` (format, lint, type gate, tests, build, `pnpm audit`). CI runs it on Node `lts`, and `vp run ci:node` (the suites and builds) on `latest`. The pre-commit hook already ran the Fallow audit.

## Changesets

Every change to a published package's behaviour or its emitted `.d.ts` (doc comments included, as a `patch`) needs a changeset: run `pnpm changeset` and commit the file with the change. Docs, CI and tooling changes need none. While pre-1.0, a breaking change is a `minor`. Never version or publish by hand: the Release workflow opens the `chore: version packages` PR, and merging it publishes (`vp run release`; `vp run release:dry-run` shows what it would publish). See [PUBLISHING.md](PUBLISHING.md).

All packages version together: `.changeset/config.json` puts every `@thomasfosterau/*` package in one `fixed` group, so each release gives them all the same version. A package marked `private` is left out until it is made public, then joins at the group's version.

## Coding guidelines

- Use Effect v4 idioms throughout, and prefer Effect's own modules (`Option`, `Result`, `Array`, `Match`, `Schema`, …) to re-inventing them. Exceptions: non-Effect APIs, adapted at the edge, and hot paths where a measurement shows plain code is needed. Read the installed `effect` package (`node_modules/effect/`) rather than guessing at its API. Import modules by namespace from deep paths (`import * as Effect from "effect/Effect"`).
- Exports follow Effect v4's layout: `index.ts` re-exports each module as a PascalCase namespace (`export * as Foo from "./Foo.ts"`), and each module is also importable through its own PascalCase subpath (`./Foo`). Private code goes in `internal/`.
- Fix lint findings rather than disabling rules; a rule is turned off only in config, scoped and with its reason.

### Comments

- A file-level comment only when it adds non-obvious context (under 50 words).
- Doc comments on exports where they help someone reading IntelliSense: what it's for, not a restatement of the signature.
- Inline comments only where the code can't explain itself: workarounds, performance, non-obvious decisions.
- Never reference GitHub issues, PRs or CI runs in code or docs; stable links to external documentation are fine.

### Tests

- Tests live in `packages/<name>/test/**/*.test.ts`, use `@effect/vitest` (`it.effect` for effectful tests) and import packages by name. Prefer snapshots for printers and generated output.
- Follow the shared [testing policy](https://github.com/thomasfosterau/create/blob/trunk/docs/testing.md). Test logic, edge cases and regressions; don't test what the type system already enforces, or trivial code.
