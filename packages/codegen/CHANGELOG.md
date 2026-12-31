# @thomasfosterau/effect-codegen

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.

## 0.1.0

### Minor Changes

- [#57](https://github.com/thomasfosterau/effect-codegen/pull/57) [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add abstract operations. The core package gains `Capability`: the capability vocabulary, the `Capabilities` service and the `Unsupported` error. The new abstract package holds a language-neutral tree with `map`, `filter`, `fold` and `iterate`, the `Lowerer` interface, and a driver that names variables, hoists loop fallbacks while keeping evaluation order, and collects every failure into `LoweringError`. The Rust and Swift packages each add a `Lowering` module: Rust iterator chains and Swift sequence methods, falling back to loops where they have no idiomatic form.

- [#36](https://github.com/thomasfosterau/effect-codegen/pull/36) [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Doc`, a language-agnostic document algebra for pretty-printing: text, soft, hard and breakable lines, concatenation, indentation and alignment, groups, `ifBreak`, line suffixes, and list combinators. Docs compare structurally.

- [#38](https://github.com/thomasfosterau/effect-codegen/pull/38) [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Printer.print`, which lays a `Doc` out to fit a page width (Prettier's fits-based algorithm) and prints it, with options for the width, spaces or tabs, tab width, line ending, trailing-whitespace trimming and a final newline. It is stack-safe on deep documents. `Doc.join` no longer overflows the call stack on very long lists.

- [#39](https://github.com/thomasfosterau/effect-codegen/pull/39) [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `SourceFile`, a generated file (path, `Doc` content and an optional header) that prints with a final newline; `Emitter.emit`, which prints and writes files through Effect's `FileSystem` and `Path`, creating directories, skipping files whose text is unchanged, supporting dry runs, and failing with typed errors for duplicate paths, paths outside the output directory and file system failures; and `MemoryFileSystem.layer`, an in-memory file system for tests and dry runs.

### Patch Changes

- [#37](https://github.com/thomasfosterau/effect-codegen/pull/37) [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add the shared AST building blocks language packages build on: `Identifier` (names validated against per-language rules, with escaping), `Literal` (string, character, integer, float and boolean values, and escapers to quote them), `Trivia` (line, block and doc comments) and `Precedence` (`needsParens`).
