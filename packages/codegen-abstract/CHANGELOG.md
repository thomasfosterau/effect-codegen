# @thomasfosterau/effect-codegen-abstract

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1

## 0.1.0

### Minor Changes

- [#84](https://github.com/thomasfosterau/effect-codegen/pull/84) [`5837465`](https://github.com/thomasfosterau/effect-codegen/commit/5837465a4ad7c6a48b8665c11bd10ec816f50909) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Lowerer.binary` also receives the operands' type, for languages whose operators depend on it, such as integer division in TypeScript.

- [#57](https://github.com/thomasfosterau/effect-codegen/pull/57) [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add abstract operations. The core package gains `Capability`: the capability vocabulary, the `Capabilities` service and the `Unsupported` error. The new abstract package holds a language-neutral tree with `map`, `filter`, `fold` and `iterate`, the `Lowerer` interface, and a driver that names variables, hoists loop fallbacks while keeping evaluation order, and collects every failure into `LoweringError`. The Rust and Swift packages each add a `Lowering` module: Rust iterator chains and Swift sequence methods, falling back to loops where they have no idiomatic form.

### Patch Changes

- Updated dependencies [[`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen@0.1.0
