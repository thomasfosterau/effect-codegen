# `@thomasfosterau/effect-codegen-csharp`

C# syntax trees and printers for [`@thomasfosterau/effect-codegen`](../codegen).

> [!WARNING]
> This package is highly experimental: it covers C# from identifiers to whole files, but the API will change.

Nodes follow [Roslyn's syntax API](https://learn.microsoft.com/dotnet/api/microsoft.codeanalysis.csharp.syntax), named without the `Syntax` suffix, and print to a core `Doc`.

## Modules

| Module       | What it covers                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| `Identifier` | C#'s identifier rules: keywords, and contextual keywords a name could be mistaken for, get an `@` prefix    |
| `Literal`    | Character, string (regular, verbatim, raw and UTF-8), integer, real, `decimal`, boolean and `null` literals |
| `Comment`    | Line and block comments, `///` documentation comments, and the comments around a node                       |
| `Ast`        | Names, types, expressions, patterns, statements, attributes, declarations and compilation units             |
| `Printer`    | Prints nodes, adding the parentheses, spacing and ordering the grammar needs                                |
| `Lowering`   | Lowers the abstract operations of `@thomasfosterau/effect-codegen-abstract` to LINQ, `foreach` or loops     |

## Usage

```ts
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-csharp/Identifier"
import * as CSharpPrinter from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Result from "effect/Result"

const id = (name: string) => Result.getOrThrow(Identifier.make(name))
const string = new Ast.PredefinedType({ keyword: "string" })

const greeter = new Ast.TypeDeclaration({
  modifiers: ["public"],
  kind: "record",
  identifier: id("Greeter"),
  parameters: [new Ast.Parameter({ type: string, identifier: id("Name") })],
  members: [
    new Ast.MethodDeclaration({
      modifiers: ["public"],
      returnType: string,
      identifier: id("Greet"),
      body: new Ast.InterpolatedString({
        form: "regular",
        contents: [
          "Hello, ",
          new Ast.Interpolation({ expression: new Ast.IdentifierName({ identifier: id("Name") }) }),
          "!"
        ]
      })
    })
  ]
})

const file = new Ast.CompilationUnit({
  namespace: new Ast.IdentifierName({ identifier: id("Example") }),
  members: [greeter]
})

Printer.print(CSharpPrinter.compilationUnit(file))
```

prints

```csharp
namespace Example;

public record Greeter(string Name)
{
  public string Greet() => $"Hello, {Name}!";
}
```

## Testing

The tests check printed C# with Roslyn, the C# compiler, through a small checker in `test/roslyn` that needs the [.NET SDK](https://dotnet.microsoft.com/download) 10 or later. Build it with `dotnet build test/roslyn -o <dir>` and set `CSHARP_CHECKER` to `<dir>/Checker.dll`; without it those tests are skipped. CI runs them in the official .NET SDK image with `CSHARP_CHECK=required`, which makes a missing checker a failure.
