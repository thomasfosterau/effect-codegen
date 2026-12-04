---
"@thomasfosterau/effect-codegen-swift": patch
---

Add Swift expressions (member access, calls with trailing closures, subscripts, optional chaining, prefix and infix operators, ternaries, casts, `try`/`await`, collections, tuples, key paths, closures, and `if`/`switch` expressions), patterns and statements (`guard`, `for`, `while`, `repeat`, `return`, `throw`, `defer`, `do`/`catch`, `break`, `continue`, `fallthrough` and labels). The printer adds parentheses from Swift's precedence groups, puts each operand of a long chain on its own line, and parenthesises trailing closures in conditions.
