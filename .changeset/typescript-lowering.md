---
"@thomasfosterau/effect-codegen-typescript": minor
---

Add `Lowering`, which lowers abstract operations into TypeScript: `map`, `filter`, `reduce` and `for…of`, with the shared loop desugaring as the fallback. `Int64` lowers to `bigint`, the other numbers to `number`, and 32-bit integer division truncates.
