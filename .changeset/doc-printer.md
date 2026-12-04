---
"@thomasfosterau/effect-codegen": minor
---

Add `Printer.print`, which lays a `Doc` out to fit a page width (Prettier's fits-based algorithm) and prints it, with options for the width, spaces or tabs, tab width, line ending, trailing-whitespace trimming and a final newline. It is stack-safe on deep documents. `Doc.join` no longer overflows the call stack on very long lists.
