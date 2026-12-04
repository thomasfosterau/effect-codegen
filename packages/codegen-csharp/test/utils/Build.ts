// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-csharp/Identifier"
import * as Arr from "effect/Array"
import * as Result from "effect/Result"
import * as Str from "effect/String"

/** A C# identifier the test knows is valid. */
export const id = (name: string): CoreIdentifier.Identifier =>
  Result.match(Identifier.make(name), { onSuccess: (ident) => ident, onFailure: (error) => assert.fail(error.message) })

const simple = (part: string, args: ReadonlyArray<Ast.TypeArgument>): Ast.SimpleName =>
  Arr.isReadonlyArrayNonEmpty(args)
    ? new Ast.GenericName({ identifier: id(part), typeArguments: args })
    : new Ast.IdentifierName({ identifier: id(part) })

/**
 * A named type: `named("Dictionary", string, int)` is
 * `Dictionary<string, int>`; dots qualify it, and the arguments go on the
 * last part.
 */
export const named = (dotted: string, ...args: ReadonlyArray<Ast.TypeArgument>): Ast.Name => {
  const parts = Str.split(dotted, ".")
  const last = parts.length - 1
  const first: Ast.Name = simple(parts[0] ?? "", last === 0 ? args : [])
  return Arr.reduce(
    Arr.drop(parts, 1),
    first,
    (left: Ast.Name, part, i): Ast.Name =>
      new Ast.QualifiedName({ left, right: simple(part, i + 1 === last ? args : []) })
  )
}

export const predefined = (keyword: Ast.PredefinedKeyword): Ast.PredefinedType => new Ast.PredefinedType({ keyword })

export const int = predefined("int")
export const string = predefined("string")

export const array = (elementType: Ast.Type, ...ranks: Arr.NonEmptyReadonlyArray<number>): Ast.ArrayType =>
  new Ast.ArrayType({ elementType, ranks })

export const nullable = (elementType: Ast.Type): Ast.NullableType => new Ast.NullableType({ elementType })

export const pointer = (elementType: Ast.Type): Ast.PointerType => new Ast.PointerType({ elementType })
