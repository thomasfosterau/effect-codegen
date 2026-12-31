# @thomasfosterau/effect-codegen-swift

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1
  - @thomasfosterau/effect-codegen-abstract@0.2.1

## 0.1.0

### Minor Changes

- [#57](https://github.com/thomasfosterau/effect-codegen/pull/57) [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add abstract operations. The core package gains `Capability`: the capability vocabulary, the `Capabilities` service and the `Unsupported` error. The new abstract package holds a language-neutral tree with `map`, `filter`, `fold` and `iterate`, the `Lowerer` interface, and a driver that names variables, hoists loop fallbacks while keeping evaluation order, and collects every failure into `LoweringError`. The Rust and Swift packages each add a `Lowering` module: Rust iterator chains and Swift sequence methods, falling back to loops where they have no idiomatic form.

### Patch Changes

- [#55](https://github.com/thomasfosterau/effect-codegen/pull/55) [`27cec42`](https://github.com/thomasfosterau/effect-codegen/commit/27cec420f5ab07b59abcbed32837bac51403775b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Swift declarations (`import`, `struct`, `class`, `enum` with cases and associated values, `protocol` with associated types and requirements, `extension`, `func`, `init`, `var`/`let` with accessors and observers, `typealias`), attributes and modifiers, local declarations in code blocks, `&` for `inout` arguments, and a `SourceFile` node whose printer lays out a whole file.

- [#56](https://github.com/thomasfosterau/effect-codegen/pull/56) [`a8bac71`](https://github.com/thomasfosterau/effect-codegen/commit/a8bac7196384648379280a942207b33aed0dba26) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Swift expressions (member access, calls with trailing closures, subscripts, optional chaining, prefix and infix operators, ternaries, casts, `try`/`await`, collections, tuples, key paths, closures, and `if`/`switch` expressions), patterns and statements (`guard`, `for`, `while`, `repeat`, `return`, `throw`, `defer`, `do`/`catch`, `break`, `continue`, `fallthrough` and labels). The printer adds parentheses from Swift's precedence groups, puts each operand of a long chain on its own line, and parenthesises trailing closures in conditions.

- [#42](https://github.com/thomasfosterau/effect-codegen/pull/42) [`dc0bc5f`](https://github.com/thomasfosterau/effect-codegen/commit/dc0bc5f4893e4b89508cf2d73c4fab7a2ce4e897) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add the Swift package's lexical layer: identifiers with keyword escaping, integer, float, boolean, nil and string literals (multi-line, raw and interpolated), comments, and printers that turn them into `Doc`s.

- [#53](https://github.com/thomasfosterau/effect-codegen/pull/53) [`c4498e0`](https://github.com/thomasfosterau/effect-codegen/commit/c4498e090a99123a969e8421a3d7b4788091cad5) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add Swift types (named and member types with generic arguments, optionals, arrays, dictionaries, tuples, function types with `async`/`throws`, compositions, `some`/`any`, metatypes, attributed types and parameter packs), attributes, and generic parameter and `where` clauses, with printers that add the parentheses the grammar needs.
- Updated dependencies [[`5837465`](https://github.com/thomasfosterau/effect-codegen/commit/5837465a4ad7c6a48b8665c11bd10ec816f50909), [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen-abstract@0.1.0
  - @thomasfosterau/effect-codegen@0.1.0
