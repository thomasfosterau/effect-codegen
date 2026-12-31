// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-csharp/Identifier"
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as String from "effect/String"

/** A C# identifier the test knows is valid. */
export const id = (name: string): CoreIdentifier.Identifier =>
  Result.match(Identifier.make(name), { onSuccess: (ident) => ident, onFailure: (error) => assert.fail(error.message) })

const simple = (part: string, args: ReadonlyArray<Ast.TypeArgument>): Ast.SimpleName =>
  Array.isReadonlyArrayNonEmpty(args)
    ? new Ast.GenericName({ identifier: id(part), typeArguments: args })
    : new Ast.IdentifierName({ identifier: id(part) })

/**
 * A named type: `named("Dictionary", string, int)` is
 * `Dictionary<string, int>`; dots qualify it, and the arguments go on the
 * last part.
 */
export const named = (dotted: string, ...args: ReadonlyArray<Ast.TypeArgument>): Ast.Name => {
  const parts = String.split(dotted, ".")
  const last = parts.length - 1
  const first: Ast.Name = simple(parts[0] ?? "", last === 0 ? args : [])
  return Array.reduce(
    Array.drop(parts, 1),
    first,
    (left: Ast.Name, part, index): Ast.Name =>
      new Ast.QualifiedName({ left, right: simple(part, index + 1 === last ? args : []) })
  )
}

export const predefined = (keyword: Ast.PredefinedKeyword): Ast.PredefinedType => new Ast.PredefinedType({ keyword })

export const int = predefined("int")
export const string = predefined("string")

export const array = (elementType: Ast.Type, ...ranks: Array.NonEmptyReadonlyArray<number>): Ast.ArrayType =>
  new Ast.ArrayType({ elementType, ranks })

export const nullable = (elementType: Ast.Type): Ast.NullableType => new Ast.NullableType({ elementType })

export const pointer = (elementType: Ast.Type): Ast.PointerType => new Ast.PointerType({ elementType })

/** A reference to a name, as an expression. */
export const ref = (text: string): Ast.IdentifierName => new Ast.IdentifierName({ identifier: id(text) })

export const binary = (left: Ast.Expression, operator: Ast.BinaryOperator, right: Ast.Expression): Ast.Binary =>
  new Ast.Binary({ left, operator, right })

export const prefix = (operator: Ast.PrefixUnary["operator"], operand: Ast.Expression): Ast.PrefixUnary =>
  new Ast.PrefixUnary({ operator, operand })

export const postfix = (operator: Ast.PostfixUnary["operator"], operand: Ast.Expression): Ast.PostfixUnary =>
  new Ast.PostfixUnary({ operator, operand })

export const assign = (
  left: Ast.Expression,
  right: Ast.Expression,
  operator: Ast.AssignmentOperator = "="
): Ast.Assignment => new Ast.Assignment({ left, operator, right })

/** `receiver.member`, or `receiver?.member`. */
export const member = (receiver: Ast.Expression, text: string, operator: "." | "?." | "->" = "."): Ast.MemberAccess =>
  new Ast.MemberAccess({ expression: receiver, operator, name: new Ast.IdentifierName({ identifier: id(text) }) })

/** A positional argument, or a named one from a `[name, value]` pair. */
export type Arg = Ast.Expression | readonly [string, Ast.Expression]

const argument = (value: Arg): Ast.Argument =>
  Predicate.hasProperty(value, "_tag")
    ? new Ast.Argument({ refKind: "none", expression: value })
    : new Ast.Argument({ name: id(value[0]), refKind: "none", expression: value[1] })

export const args = (values: ReadonlyArray<Arg>): ReadonlyArray<Ast.Argument> => Array.map(values, argument)

/** A call of a name, or of an expression. */
export const call = (callee: string | Ast.Expression, ...values: ReadonlyArray<Arg>): Ast.Invocation =>
  new Ast.Invocation({ expression: Predicate.isString(callee) ? ref(callee) : callee, arguments: args(values) })

export const parameter = (name: string, of?: Ast.Type): Ast.Parameter =>
  of === undefined ? new Ast.Parameter({ identifier: id(name) }) : new Ast.Parameter({ type: of, identifier: id(name) })

export const lambda = (parameters: ReadonlyArray<Ast.Parameter>, body: Ast.Expression | Ast.Block): Ast.Lambda =>
  new Ast.Lambda({ parameters, body })

export const block = (...statements: ReadonlyArray<Ast.Statement>): Ast.Block => new Ast.Block({ statements })

export const exprStatement = (expression: Ast.Expression): Ast.ExpressionStatement =>
  new Ast.ExpressionStatement({ expression })

export const local = (name: string, initializer: Ast.Expression, of: "var" | Ast.Type = "var"): Ast.LocalDeclaration =>
  new Ast.LocalDeclaration({
    kind: "plain",
    declaration: new Ast.VariableDeclaration({
      type: of,
      variables: [new Ast.VariableDeclarator({ identifier: id(name), initializer })]
    })
  })

export const returns = (expression?: Ast.Expression): Ast.Return =>
  expression === undefined ? new Ast.Return({}) : new Ast.Return({ expression })

export const ifElse = (condition: Ast.Expression, statement: Ast.Statement, otherwise?: Ast.Statement): Ast.If =>
  otherwise === undefined ? new Ast.If({ condition, statement }) : new Ast.If({ condition, statement, else: otherwise })

/** `Console.WriteLine(value)`. */
export const writeLine = (value: Ast.Expression): Ast.ExpressionStatement =>
  exprStatement(call(member(named("System.Console"), "WriteLine"), value))
