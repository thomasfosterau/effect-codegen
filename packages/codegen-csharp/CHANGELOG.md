# @thomasfosterau/effect-codegen-csharp

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1
  - @thomasfosterau/effect-codegen-abstract@0.2.1

## 0.1.0

### Minor Changes

- [#78](https://github.com/thomasfosterau/effect-codegen/pull/78) [`16df800`](https://github.com/thomasfosterau/effect-codegen/commit/16df800169041553732fe6a134cdf196f3b35ea9) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add C# declarations and compilation units: classes, structs, interfaces, records and record structs with primary constructors, enums, delegates, methods, constructors, finalizers, fields, constants, properties, indexers, events, operators, conversions and extension blocks; attributes with targets, on declarations, parameters and type parameters; modifiers in .NET's conventional order; block and file-scoped namespaces, `using` directives and `extern alias`; and a compilation unit with `#nullable`, global attributes and top-level statements. Statements now carry comments too.

- [#77](https://github.com/thomasfosterau/effect-codegen/pull/77) [`302e0f2`](https://github.com/thomasfosterau/effect-codegen/commit/302e0f222cecf29ddd9c398fc93fe144e50d8cc1) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add C# expressions, patterns and statements and their printer: operators with the parentheses precedence needs (including casts of negative operands and `<`/`>` pairs that would read as generics), interpolated strings in regular, verbatim and raw forms, lambdas, object, array and collection creation, `switch` and `with` expressions, every pattern form, and every statement a method body can hold, with dangling `else`s braced.

- [#74](https://github.com/thomasfosterau/effect-codegen/pull/74) [`7896f55`](https://github.com/thomasfosterau/effect-codegen/commit/7896f55923bdf4ce8e7e8d709f7405afa225789d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add the C# package with its lexical layer: identifiers with `@` escaping for keywords and the contextual keywords a name could be mistaken for; character, string (regular, verbatim, raw and UTF-8), integer, real, `decimal`, boolean and `null` literals; and line, block and `///` documentation comments.

- [#80](https://github.com/thomasfosterau/effect-codegen/pull/80) [`fdd44c8`](https://github.com/thomasfosterau/effect-codegen/commit/fdd44c851a21b1f3055fdb0fb8886af62016fb18) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Lowering`, which lowers abstract operations into C#: `map` and `filter` become LINQ `Select` and `Where` collected with `ToArray` or `ToList`, `fold` becomes `Aggregate`, and `iterate` a `foreach` loop, with the shared loop desugaring for anything else. Arrays lower to C# arrays, lists to `List<T>`, optionals to nullable types and functions to `Func<…>`.

- [#76](https://github.com/thomasfosterau/effect-codegen/pull/76) [`a08fadf`](https://github.com/thomasfosterau/effect-codegen/commit/a08fadf582f6df04a02cb9e72bb3421b7ad11ef7) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add C# types and their printer: names (simple, generic, qualified and `global::`), keyword types, arrays with ranks, nullable types, pointers, tuples, function pointers, `ref` and `scoped` types, unbound generic names, type parameters with variance, and constraint clauses printed in the order C# requires.

### Patch Changes

- Updated dependencies [[`5837465`](https://github.com/thomasfosterau/effect-codegen/commit/5837465a4ad7c6a48b8665c11bd10ec816f50909), [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen-abstract@0.1.0
  - @thomasfosterau/effect-codegen@0.1.0
