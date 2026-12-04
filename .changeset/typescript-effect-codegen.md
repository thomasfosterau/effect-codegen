---
"@thomasfosterau/effect-codegen-typescript": minor
---

Add `EffectCodegen`, interop with Effect's `Codegen` module. `expression`, `type`, `statement`, `statements` and `fromDoc` print syntax trees as `Codegen` fragments, resolving `Codegen` bindings to the names and imports the module chooses; `toDoc` and `toSourceFile` turn a `Codegen` module into a document or a source file for `Emitter.emit`. The `effect` peer floor rises to 4.1.5, the release that added `Codegen`.
