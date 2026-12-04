---
"@thomasfosterau/effect-codegen-csharp": minor
---

Add `Lowering`, which lowers abstract operations into C#: `map` and `filter` become LINQ `Select` and `Where` collected with `ToArray` or `ToList`, `fold` becomes `Aggregate`, and `iterate` a `foreach` loop, with the shared loop desugaring for anything else. Arrays lower to C# arrays, lists to `List<T>`, optionals to nullable types and functions to `Func<…>`.
