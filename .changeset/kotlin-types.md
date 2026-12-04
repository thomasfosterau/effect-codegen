---
"@thomasfosterau/effect-codegen-kotlin": minor
---

Add Kotlin types: `Ast` models user types with type arguments and variance projections (`in`, `out`, `*`), nullable, function (with receivers and `suspend`), annotated and definitely non-nullable types, type parameters and `where` constraints; `Printer` prints them, parenthesising wherever the grammar needs it and breaking long argument lists one per line.
