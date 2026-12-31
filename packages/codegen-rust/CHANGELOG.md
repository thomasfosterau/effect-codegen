# @thomasfosterau/effect-codegen-rust

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1
  - @thomasfosterau/effect-codegen-abstract@0.2.1

## 0.1.0

### Minor Changes

- [#57](https://github.com/thomasfosterau/effect-codegen/pull/57) [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add abstract operations. The core package gains `Capability`: the capability vocabulary, the `Capabilities` service and the `Unsupported` error. The new abstract package holds a language-neutral tree with `map`, `filter`, `fold` and `iterate`, the `Lowerer` interface, and a driver that names variables, hoists loop fallbacks while keeping evaluation order, and collects every failure into `LoweringError`. The Rust and Swift packages each add a `Lowering` module: Rust iterator chains and Swift sequence methods, falling back to loops where they have no idiomatic form.

- [#49](https://github.com/thomasfosterau/effect-codegen/pull/49) [`969a5a5`](https://github.com/thomasfosterau/effect-codegen/commit/969a5a59026dbfc2c3dcb0deada3f79e7f6d5c33) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Rust expressions, patterns, statements and blocks. The printer adds the parentheses precedence and the grammar need, including casts before `<`, struct literals in `if`/`match` heads, block-like expressions at the start of a statement and `let … else` initialisers.

- [#50](https://github.com/thomasfosterau/effect-codegen/pull/50) [`4d07b25`](https://github.com/thomasfosterau/effect-codegen/commit/4d07b258843e2956592130b4bfea9e1b7a6067cc) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Rust items (`fn`, `struct`, `enum`, `impl`, `trait`, `use`, `mod`, `const`, `static`, `type` and macro items), attributes, visibility, items inside blocks, and a `File` node that prints a whole source file.

- [#45](https://github.com/thomasfosterau/effect-codegen/pull/45) [`bb0bfe9`](https://github.com/thomasfosterau/effect-codegen/commit/bb0bfe964061110433d0e9fbbc86bbee4c59df92) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add the Rust package: identifiers with raw-identifier escaping, lifetimes, paths, every kind of literal, and comments, printed to a `Doc`.

- [#46](https://github.com/thomasfosterau/effect-codegen/pull/46) [`c39af65`](https://github.com/thomasfosterau/effect-codegen/commit/c39af65568baeae9d8b3e2b66695fc9687cec5a9) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Rust types (paths with generic arguments, references, pointers, tuples, arrays, slices, `impl`/`dyn` traits, function pointers, never and inferred types) and generics (lifetime, type and const parameters, bounds and `where` clauses), with the parentheses the grammar needs.

### Patch Changes

- Updated dependencies [[`5837465`](https://github.com/thomasfosterau/effect-codegen/commit/5837465a4ad7c6a48b8665c11bd10ec816f50909), [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen-abstract@0.1.0
  - @thomasfosterau/effect-codegen@0.1.0
