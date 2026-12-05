---
"@thomasfosterau/effect-codegen-wgsl": patch
---

`Builder.for` types its counter as a `u32` unless its bounds are `i32`, and `Builder.Block` is exported as a type.
