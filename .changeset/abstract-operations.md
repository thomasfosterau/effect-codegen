---
"@thomasfosterau/effect-codegen": minor
"@thomasfosterau/effect-codegen-abstract": minor
"@thomasfosterau/effect-codegen-rust": minor
"@thomasfosterau/effect-codegen-swift": minor
---

Add abstract operations. The core package gains `Capability`: the capability vocabulary, the `Capabilities` service and the `Unsupported` error. The new abstract package holds a language-neutral tree with `map`, `filter`, `fold` and `iterate`, the `Lowerer` interface, and a driver that names variables, hoists loop fallbacks while keeping evaluation order, and collects every failure into `LoweringError`. The Rust and Swift packages each add a `Lowering` module: Rust iterator chains and Swift sequence methods, falling back to loops where they have no idiomatic form.
