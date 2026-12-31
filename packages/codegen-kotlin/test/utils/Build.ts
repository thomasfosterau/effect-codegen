// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-kotlin/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen-kotlin/Literal"
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as String from "effect/String"

/** A Kotlin identifier the test knows is valid. */
export const id = (name: string): CoreIdentifier.Identifier =>
  Result.match(Identifier.make(name), { onSuccess: (ident) => ident, onFailure: (error) => assert.fail(error.message) })

/** A type argument: a type is invariant. */
export type Arg = Ast.Type | Ast.TypeArgument

const arg = (value: Arg): Ast.TypeArgument =>
  Predicate.isTagged(value, "TypeProjection") || Predicate.isTagged(value, "StarProjection")
    ? value
    : new Ast.TypeProjection({ variance: "invariant", type: value })

/** A named type: `type("Map", string, int)` is `Map<String, Int>`; dots qualify it. */
export const type = (name: string, ...args: ReadonlyArray<Arg>): Ast.UserType => {
  const parts = String.split(name, ".")
  const last = parts.length - 1
  return new Ast.UserType({
    segments: Array.map(
      parts,
      (part, index) =>
        new Ast.SimpleUserType({ name: id(part), typeArguments: index === last ? Array.map(args, arg) : [] })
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
    parameters: Array.map(parameters, (parameter) =>
      Predicate.hasProperty(parameter, "_tag")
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

export const annotated = (names: Array.NonEmptyReadonlyArray<string>, of: Ast.Type): Ast.AnnotatedType =>
  new Ast.AnnotatedType({ annotations: Array.map(names, annotation), type: of })

/** A reference to a name. */
export const name = (text: string): Ast.NameReference => new Ast.NameReference({ name: id(text) })

export const int = (value: number): Ast.Expression => Literal.integer(BigInt(value))

/** A binary operation; an operator that isn't symbolic is an infix call. */
export const binary = (left: Ast.Expression, operator: string, right: Ast.Expression): Ast.BinaryExpression =>
  new Ast.BinaryExpression({
    left,
    operator: Schema.is(Ast.BinaryOperator)(operator) ? operator : id(operator),
    right
  })

export const prefix = (operator: Ast.PrefixExpression["operator"], operand: Ast.Expression): Ast.PrefixExpression =>
  new Ast.PrefixExpression({ operator, operand })

export const postfix = (operator: Ast.PostfixExpression["operator"], operand: Ast.Expression): Ast.PostfixExpression =>
  new Ast.PostfixExpression({ operator, operand })

/** A positional argument, or a named one from a `[name, value]` pair. */
export type Argument = Ast.Expression | readonly [string, Ast.Expression]

const argument = (value: Argument): Ast.ValueArgument =>
  Predicate.hasProperty(value, "_tag")
    ? new Ast.ValueArgument({ isSpread: false, expression: value })
    : new Ast.ValueArgument({ name: id(value[0]), isSpread: false, expression: value[1] })

/** A call of a name or an expression, with an optional trailing lambda. */
export const call = (
  callee: string | Ast.Expression,
  args: ReadonlyArray<Argument> = [],
  trailingLambda?: Ast.LambdaExpression
): Ast.CallExpression => {
  const fields = {
    callee: Predicate.isString(callee) ? name(callee) : callee,
    typeArguments: [],
    arguments: Array.map(args, argument)
  }
  return trailingLambda === undefined
    ? new Ast.CallExpression(fields)
    : new Ast.CallExpression({ ...fields, trailingLambda })
}

/** `receiver.selector`; a string selector is a name. */
export const dot = (
  receiver: Ast.Expression,
  selector: string | Ast.CallExpression,
  operator: "." | "?." = "."
): Ast.QualifiedExpression =>
  new Ast.QualifiedExpression({
    receiver,
    operator,
    selector: Predicate.isString(selector) ? name(selector) : selector
  })

/** A lambda; parameters are names. */
export const lambda = (
  parameters: ReadonlyArray<string>,
  ...statements: ReadonlyArray<Ast.Statement>
): Ast.LambdaExpression =>
  new Ast.LambdaExpression({
    parameters: Array.map(parameters, (parameter) => new Ast.LambdaParameter({ name: id(parameter) })),
    statements
  })

export const block = (...statements: ReadonlyArray<Ast.Statement>): Ast.Block => new Ast.Block({ statements })

export const ifElse = (
  condition: Ast.Expression,
  thenBranch: Ast.ControlStructureBody,
  elseBranch?: Ast.ControlStructureBody
): Ast.IfExpression =>
  elseBranch === undefined
    ? new Ast.IfExpression({ condition, thenBranch })
    : new Ast.IfExpression({ condition, thenBranch, elseBranch })

export const returns = (expression?: Ast.Expression): Ast.ReturnExpression =>
  expression === undefined ? new Ast.ReturnExpression({}) : new Ast.ReturnExpression({ expression })

export const val = (text: string, initializer: Ast.Expression): Ast.Property =>
  new Ast.Property({ isVar: false, name: id(text), initializer })
