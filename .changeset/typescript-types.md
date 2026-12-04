---
"@thomasfosterau/effect-codegen-typescript": minor
---

Add TypeScript types to `Ast` and a `Printer` for them: keyword, `this`, reference, literal, template literal, array, tuple (labelled, optional and rest elements), union, intersection, function and constructor types with type predicates, object types with every kind of member, `typeof` queries, `keyof`/`readonly`/`unique`, indexed access, conditional types with `infer`, mapped types and import types, plus type parameters with `const`/`in`/`out` modifiers. The printer parenthesises only where the grammar needs it and breaks long unions and object types Prettier style.
