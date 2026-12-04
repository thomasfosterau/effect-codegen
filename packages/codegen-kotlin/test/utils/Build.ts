// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
import * as Arr from "effect/Array"
import * as P from "effect/Predicate"
import * as Result from "effect/Result"
import * as Str from "effect/String"

/** A Kotlin identifier the test knows is valid. */
export const id = (name: string): CoreIdentifier.Identifier =>
  Result.match(Identifier.make(name), { onSuccess: (ident) => ident, onFailure: (error) => assert.fail(error.message) })

/** A type argument: a type is invariant. */
export type Arg = Ast.Type | Ast.TypeArgument

const arg = (value: Arg): Ast.TypeArgument =>
  P.isTagged(value, "TypeProjection") || P.isTagged(value, "StarProjection")
    ? value
    : new Ast.TypeProjection({ variance: "invariant", type: value })

/** A named type: `type("Map", string, int)` is `Map<String, Int>`; dots qualify it. */
export const type = (name: string, ...args: ReadonlyArray<Arg>): Ast.UserType => {
  const parts = Str.split(name, ".")
  const last = parts.length - 1
  return new Ast.UserType({
    segments: Arr.map(
      parts,
      (part, i) => new Ast.SimpleUserType({ name: id(part), typeArguments: i === last ? Arr.map(args, arg) : [] })
    )
  })
}

/** `out T` or `in T`. */
export const projection = (variance: Ast.Variance, of: Ast.Type): Ast.TypeProjection =>
  new Ast.TypeProjection({ variance, type: of })

export const star = new Ast.StarProjection({})

export const nullable = (of: Ast.Type): Ast.NullableType => new Ast.NullableType({ type: of })

/** A function type; parameters are types or `[name, type]` pairs. */
export const fn = (
  parameters: ReadonlyArray<Ast.Type | readonly [string, Ast.Type]>,
  returnType: Ast.Type,
  options?: { readonly receiver?: Ast.Type; readonly isSuspend?: boolean }
): Ast.FunctionType => {
  const fields = {
    parameters: Arr.map(parameters, (parameter) =>
      P.hasProperty(parameter, "_tag")
        ? new Ast.FunctionTypeParameter({ type: parameter })
        : new Ast.FunctionTypeParameter({ name: id(parameter[0]), type: parameter[1] })
    ),
    returnType,
    isSuspend: options?.isSuspend ?? false
  }
  return options?.receiver === undefined
    ? new Ast.FunctionType(fields)
    : new Ast.FunctionType({ ...fields, receiver: options.receiver })
}

export const annotation = (name: string): Ast.Annotation => new Ast.Annotation({ type: type(name) })

export const annotated = (names: Arr.NonEmptyReadonlyArray<string>, of: Ast.Type): Ast.AnnotatedType =>
  new Ast.AnnotatedType({ annotations: Arr.map(names, annotation), type: of })
