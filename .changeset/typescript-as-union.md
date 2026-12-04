---
"@thomasfosterau/effect-codegen-typescript": patch
---

Parenthesise `x as T` before `|`, `&` and `<`, which would otherwise continue the type (`x as T | y` parses as `x as (T | y)`).
