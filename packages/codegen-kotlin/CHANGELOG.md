# @thomasfosterau/effect-codegen-kotlin

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1

## 0.1.0

### Minor Changes

- [#52](https://github.com/thomasfosterau/effect-codegen/pull/52) [`4c2c9b2`](https://github.com/thomasfosterau/effect-codegen/commit/4c2c9b22067060085e212c5d7452a51b986d527e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Kotlin declarations and source files: classes (data, sealed, enum, value, inner), interfaces, objects and companion objects, functions, properties with accessors and delegates, type aliases, constructors and initializers, annotations with arguments and use-site targets, modifiers, imports and packages. `Property` gains declaration fields.

- [#51](https://github.com/thomasfosterau/effect-codegen/pull/51) [`546cf5d`](https://github.com/thomasfosterau/effect-codegen/commit/546cf5d5987219eb401cb6d0aa16eca3fc307386) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Kotlin expressions and statements: calls with named arguments and trailing lambdas, lambdas, safe calls, operators printed with Kotlin's precedence, `if`, `when`, `try`, string templates, local variables, assignments and loops. String templates move from `Literal` to `Ast.StringTemplate`, built with `Ast.string`.

- [#44](https://github.com/thomasfosterau/effect-codegen/pull/44) [`612fa7e`](https://github.com/thomasfosterau/effect-codegen/commit/612fa7e620eca0ebe85d91c2c58aa49027bb123b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `@thomasfosterau/effect-codegen-kotlin` with Kotlin's lexical layer: `Identifier` (the specification's identifier rules, with hard keywords and other invalid names escaped in backticks or refused), `Literal` (escaped and raw string templates, `Char`, integer, floating-point, boolean and `null` literals, range-checked and escaped so any value prints as valid Kotlin) and `Comment` (line and block comments, KDoc, and the comments around a node).

- [#48](https://github.com/thomasfosterau/effect-codegen/pull/48) [`87c213c`](https://github.com/thomasfosterau/effect-codegen/commit/87c213ce0992972d5005da118d145c4d99154b52) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Kotlin types: `Ast` models user types with type arguments and variance projections (`in`, `out`, `*`), nullable, function (with receivers and `suspend`), annotated and definitely non-nullable types, type parameters and `where` constraints; `Printer` prints them, parenthesising wherever the grammar needs it and breaking long argument lists one per line.

### Patch Changes

- Updated dependencies [[`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen@0.1.0
