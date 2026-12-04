# `@thomasfosterau/effect-codegen-csharp`

C# syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental and not yet functional: so far it covers C#'s identifiers, literals, comments, types, expressions, patterns and statements, and the API will change.

Nodes follow [Roslyn's syntax API](https://learn.microsoft.com/dotnet/api/microsoft.codeanalysis.csharp.syntax), named without the `Syntax` suffix, and print to a core `Doc`.

## Modules

| Module       | What it covers                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| `Identifier` | C#'s identifier rules: keywords, and contextual keywords a name could be mistaken for, get an `@` prefix    |
| `Literal`    | Character, string (regular, verbatim, raw and UTF-8), integer, real, `decimal`, boolean and `null` literals |
| `Comment`    | Line and block comments, `///` documentation comments, and the comments around a node                       |
| `Ast`        | Names, types, type parameters and constraints, expressions, patterns and statements                         |
| `Printer`    | Prints nodes, adding the parentheses, spacing and ordering the grammar needs                                |

## Testing

The tests check printed C# with Roslyn, the C# compiler, through a small checker in `test/roslyn` that needs the [.NET SDK](https://dotnet.microsoft.com/download) 10 or later. Build it with `dotnet build test/roslyn -o <dir>` and set `CSHARP_CHECKER` to `<dir>/Checker.dll`; without it those tests are skipped. CI runs them in the official .NET SDK image with `CSHARP_CHECK=required`, which makes a missing checker a failure.
