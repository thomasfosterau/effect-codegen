---
"@thomasfosterau/effect-codegen": minor
---

Add `SourceFile`, a generated file (path, `Doc` content and an optional header) that prints with a final newline; `Emitter.emit`, which prints and writes files through Effect's `FileSystem` and `Path`, creating directories, skipping files whose text is unchanged, supporting dry runs, and failing with typed errors for duplicate paths, paths outside the output directory and file system failures; and `MemoryFileSystem.layer`, an in-memory file system for tests and dry runs.
