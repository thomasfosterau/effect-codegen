# @thomasfosterau/effect-codegen-wasm

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1

## 0.1.0

### Minor Changes

- [#59](https://github.com/thomasfosterau/effect-codegen/pull/59) [`51568f0`](https://github.com/thomasfosterau/effect-codegen/commit/51568f05dec179f0dc3f4191988da461e1aa3f6a) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Model WebAssembly instructions (numeric, parametric, variable, memory, control and reference) with optional nested operands, add function bodies (`Func.body`, now required), and print bodies in flat or folded form, chosen per module (`print(module, { style })`) or per function (`Func.style`).

- [#41](https://github.com/thomasfosterau/effect-codegen/pull/41) [`a65a828`](https://github.com/thomasfosterau/effect-codegen/commit/a65a828d67c496392e5bfb4031bae773200bdc09) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `@thomasfosterau/effect-codegen-wasm`: an AST for WebAssembly text format modules (identifiers and indices, value and reference types, function types, limits, and the `type`, `import`, `export`, `func`, `table`, `memory`, `global`, `data`, `elem` and `start` fields, with constant instructions for initialisers and offsets) and a printer to `Doc`.

### Patch Changes

- Updated dependencies [[`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen@0.1.0
