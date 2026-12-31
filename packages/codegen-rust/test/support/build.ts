// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as Ident from "@thomasfosterau/effect-codegen-rust/Ident"
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

/** A Rust identifier the test knows is valid. */
export const id = (name: string): Identifier.Identifier =>
  Result.match(Ident.make(name), { onSuccess: (ident) => ident, onFailure: (error) => assert.fail(error.message) })

const isPathKeyword = Schema.is(Ast.PathKeyword)

/** A path segment, with generic arguments when given. */
export const seg = (name: string, args?: Ast.PathArguments): Ast.PathSegment => {
  const ident = isPathKeyword(name) ? name : id(name)
  return args === undefined ? new Ast.PathSegment({ ident }) : new Ast.PathSegment({ ident, arguments: args })
}

/** A path of segments, each a name or a built segment. */
export const path = (...segments: Array.NonEmptyReadonlyArray<string | Ast.PathSegment>): Ast.Path =>
  new Ast.Path({
    leadingColon: false,
    segments: Array.map(segments, (segment) => (Predicate.isString(segment) ? seg(segment) : segment))
  })

/** A segment with angle-bracketed arguments: `Vec<T>`. */
export const generic = (name: string, ...args: Array.NonEmptyReadonlyArray<Ast.GenericArgument>): Ast.PathSegment =>
  seg(name, new Ast.AngleBracketedGenericArguments({ args }))

/** A path type. */
export const ty = (...segments: Array.NonEmptyReadonlyArray<string | Ast.PathSegment>): Ast.TypePath =>
  new Ast.TypePath({ path: path(...segments) })

/** A lifetime: `lt("a")` is `'a`. */
export const lt = (name: string): Ast.Lifetime =>
  new Ast.Lifetime({ ident: name === "static" || name === "_" ? name : id(name) })

/** A trait bound on a path. */
export const bound = (...segments: Array.NonEmptyReadonlyArray<string | Ast.PathSegment>): Ast.TraitBound =>
  new Ast.TraitBound({ path: path(...segments) })

/** An integer literal expression. */
export const int = (value: bigint): Ast.ExprLit =>
  new Ast.ExprLit({ lit: new Ast.LitInt({ value: new Literal.IntegerLiteral({ value }) }) })

/** A path expression. */
export const variable = (...segments: Array.NonEmptyReadonlyArray<string | Ast.PathSegment>): Ast.ExprPath =>
  new Ast.ExprPath({ path: path(...segments) })
