# @thomasfosterau/effect-codegen-typescript

## 0.2.1

### Patch Changes

- [#133](https://github.com/thomasfosterau/effect-codegen/pull/133) [`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged.
- Updated dependencies [[`463cc46`](https://github.com/thomasfosterau/effect-codegen/commit/463cc46ac0d4e8537e9e1ba29390e6f74878fb87)]:
  - @thomasfosterau/effect-codegen@0.2.1
  - @thomasfosterau/effect-codegen-abstract@0.2.1

## 0.1.0

### Minor Changes

- [#82](https://github.com/thomasfosterau/effect-codegen/pull/82) [`291034f`](https://github.com/thomasfosterau/effect-codegen/commit/291034f70fc3a4c2f81272c7d8673d0f2cf3b684) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add declarations, modules and source files: functions with overloads, classes (decorators, parameter properties, fields, accessors, index signatures, static blocks and every member modifier), interfaces, type aliases, enums, namespaces and ambient modules, every form of `import` and `export` (attributes, `type`-only, `import x = require()` and `export =`), and `SourceFile`, which prints a whole file under a header comment. Statements, class members, enum members and interface members can carry comments.

- [#85](https://github.com/thomasfosterau/effect-codegen/pull/85) [`3b483e2`](https://github.com/thomasfosterau/effect-codegen/commit/3b483e27f4e79d276fbb7fb155c763247acc8151) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `EffectCodegen`, interop with Effect's `Codegen` module. `expression`, `type`, `statement`, `statements` and `fromDoc` print syntax trees as `Codegen` fragments, resolving `Codegen` bindings to the names and imports the module chooses; `toDoc` and `toSourceFile` turn a `Codegen` module into a document or a source file for `Emitter.emit`. The `effect` peer floor rises to 4.1.5, the release that added `Codegen`.

- [#79](https://github.com/thomasfosterau/effect-codegen/pull/79) [`4620337`](https://github.com/thomasfosterau/effect-codegen/commit/462033786fc5b21f74148f9861db92798414a690) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add expressions and statements to the TypeScript AST and printer: literals, templates, member access, calls, operators with the parentheses precedence needs, arrow and function expressions, object and array literals, and every statement form, with Prettier-style line breaking.

- [#83](https://github.com/thomasfosterau/effect-codegen/pull/83) [`5bdd5df`](https://github.com/thomasfosterau/effect-codegen/commit/5bdd5df0720b9cc1e05809b571bad188ee527997) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add JSX: elements, self-closing elements and fragments, intrinsic, hyphenated, namespaced and member tag names with type arguments, string, expression and spread attributes, and text, expression and element children. Text is escaped so it reaches the element unchanged, whitespace included, and multi-line JSX breaks Prettier style, in parentheses with one child element per line.

- [#84](https://github.com/thomasfosterau/effect-codegen/pull/84) [`5837465`](https://github.com/thomasfosterau/effect-codegen/commit/5837465a4ad7c6a48b8665c11bd10ec816f50909) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `Lowering`, which lowers abstract operations into TypeScript: `map`, `filter`, `reduce` and `for…of`, with the shared loop desugaring as the fallback. `Int64` lowers to `bigint`, the other numbers to `number`, and 32-bit integer division truncates.

- [#73](https://github.com/thomasfosterau/effect-codegen/pull/73) [`fdf0b6e`](https://github.com/thomasfosterau/effect-codegen/commit/fdf0b6ed82b229a547ace2128bf54946ea84e71c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `@thomasfosterau/effect-codegen-typescript` with TypeScript's lexical layer: identifiers (bindings that refuse reserved words, property names that allow them, and private `#names`), string, number, bigint, boolean, `null` and regular expression literals with template text escaping, and line, block and JSDoc comments with the trivia around a node.

- [#75](https://github.com/thomasfosterau/effect-codegen/pull/75) [`5eda84a`](https://github.com/thomasfosterau/effect-codegen/commit/5eda84abdd9c647b3c3d0ecb596a8f2f3666f7fb) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add TypeScript types to `Ast` and a `Printer` for them: keyword, `this`, reference, literal, template literal, array, tuple (labelled, optional and rest elements), union, intersection, function and constructor types with type predicates, object types with every kind of member, `typeof` queries, `keyof`/`readonly`/`unique`, indexed access, conditional types with `infer`, mapped types and import types, plus type parameters with `const`/`in`/`out` modifiers. The printer parenthesises only where the grammar needs it and breaks long unions and object types Prettier style.

### Patch Changes

- [#81](https://github.com/thomasfosterau/effect-codegen/pull/81) [`17f04fc`](https://github.com/thomasfosterau/effect-codegen/commit/17f04fcf8f2b7e04222f3c3c10437504f6cef79b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Parenthesise `x as T` before `|`, `&` and `<`, which would otherwise continue the type (`x as T | y` parses as `x as (T | y)`).
- Updated dependencies [[`5837465`](https://github.com/thomasfosterau/effect-codegen/commit/5837465a4ad7c6a48b8665c11bd10ec816f50909), [`f476e00`](https://github.com/thomasfosterau/effect-codegen/commit/f476e00f17d497c62454c6233bbbe8c03b653e5f), [`099e719`](https://github.com/thomasfosterau/effect-codegen/commit/099e7193792e7c259090cf92d7bac01b19f4bfdf), [`a8bb17b`](https://github.com/thomasfosterau/effect-codegen/commit/a8bb17b45b66bb64f064e7fa34ae883b5bb0fa46), [`0a3378a`](https://github.com/thomasfosterau/effect-codegen/commit/0a3378ac16ef160b6daded2663b1a46cfa5ae7d0), [`503ed25`](https://github.com/thomasfosterau/effect-codegen/commit/503ed253e21636add980abc1ce2357d0dd1abbb8)]:
  - @thomasfosterau/effect-codegen-abstract@0.1.0
  - @thomasfosterau/effect-codegen@0.1.0
