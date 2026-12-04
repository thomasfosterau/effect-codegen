---
"@thomasfosterau/effect-codegen": patch
---

Add the shared AST building blocks language packages build on: `Identifier` (names validated against per-language rules, with escaping), `Literal` (string, character, integer, float and boolean values, and escapers to quote them), `Trivia` (line, block and doc comments) and `Precedence` (`needsParens`).
