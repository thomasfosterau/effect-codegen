# effect-codegen

An experimental code generation library for [Effect](https://effect.website): language-agnostic documents and printing, with language ASTs and printers built on them.

> [!CAUTION]
> Experimental and pre-1.0, largely written with Claude Code. The API will change.

The core package, [`@thomasfosterau/effect-codegen`](packages/codegen), holds the documents and printer; each `@thomasfosterau/effect-codegen-<language>` package builds a language's AST and printer on it, and `-abstract` the shared building blocks. All are published to npm from this repository. See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) to contribute; agents also read [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE.md)
