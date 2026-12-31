// Shorthands for building nodes in tests.
import { assert } from "@effect/vitest"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-typescript/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen-typescript/Literal"
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as String from "effect/String"

const valid = <A>(result: Result.Result<A, { readonly message: string }>): A =>
  Result.match(result, { onSuccess: (value) => value, onFailure: (error) => assert.fail(error.message) })

/** A binding the test knows is valid. */
export const id = (name: string): CoreIdentifier.Identifier => valid(Identifier.make(name))

/** A property or member name the test knows is valid; reserved words are fine. */
export const name = (text: string): CoreIdentifier.Identifier => valid(Identifier.makeName(text))

export const keyword = (word: Ast.TypeKeyword): Ast.KeywordType => new Ast.KeywordType({ keyword: word })

export const string = keyword("string")
export const number = keyword("number")
export const boolean = keyword("boolean")
export const unknown = keyword("unknown")
export const never = keyword("never")

/** A type reference: `ref("Map", string, number)` is `Map<string, number>`; dots qualify it. */
export const ref = (typeName: string, ...typeArguments: ReadonlyArray<Ast.Type>): Ast.TypeReference => {
  const [first, ...rest] = String.split(typeName, ".")
  return new Ast.TypeReference({ typeName: [id(first ?? ""), ...Array.map(rest, name)], typeArguments })
}

export const literal = (value: string | number | boolean): Ast.LiteralType =>
  new Ast.LiteralType({
    literal: String.isString(value)
      ? Literal.string(value)
      : Predicate.isNumber(value)
        ? Literal.number(value)
        : Literal.boolean(value)
  })

export const union = (...types: ReadonlyArray<Ast.Type>): Ast.UnionType => new Ast.UnionType({ types })
export const intersection = (...types: ReadonlyArray<Ast.Type>): Ast.IntersectionType =>
  new Ast.IntersectionType({ types })
export const array = (elementType: Ast.Type): Ast.ArrayType => new Ast.ArrayType({ elementType })

/** A parameter: a name and type, `?` for optional and `...` for rest prefixed to the name. */
export const param = (text: string, type?: Ast.Type): Ast.Parameter => {
  const isRest = text.startsWith("...")
  const isOptional = text.endsWith("?")
  const bare = text.replace(/^\.\.\./, "").replace(/\?$/, "")
  const fields = { isRest, isOptional, name: bare === "this" ? ("this" as const) : id(bare) }
  return type === undefined ? new Ast.Parameter(fields) : new Ast.Parameter({ ...fields, type })
}

export const fn = (
  parameters: ReadonlyArray<Ast.Parameter>,
  returns: Ast.Type | Ast.TypePredicate,
  typeParameters: ReadonlyArray<Ast.TypeParameter> = []
): Ast.FunctionType => new Ast.FunctionType({ typeParameters, parameters, type: returns })

export const typeParam = (text: string, constraint?: Ast.Type): Ast.TypeParameter =>
  constraint === undefined
    ? new Ast.TypeParameter({ name: id(text) })
    : new Ast.TypeParameter({ name: id(text), constraint })

export const prop = (
  text: string,
  type: Ast.Type,
  options?: { readonly optional?: boolean; readonly readonly?: boolean }
) =>
  new Ast.PropertySignature({
    name: name(text),
    type,
    isOptional: options?.optional ?? false,
    isReadonly: options?.readonly ?? false
  })

export const typeLiteral = (...members: ReadonlyArray<Ast.TypeElement>): Ast.TypeLiteral =>
  new Ast.TypeLiteral({ members })

export const conditional = (
  checkType: Ast.Type,
  extendsType: Ast.Type,
  trueType: Ast.Type,
  falseType: Ast.Type
): Ast.ConditionalType => new Ast.ConditionalType({ checkType, extendsType, trueType, falseType })

export const infer = (text: string, constraint?: Ast.Type): Ast.InferType =>
  constraint === undefined ? new Ast.InferType({ name: id(text) }) : new Ast.InferType({ name: id(text), constraint })

export const keyof = (type: Ast.Type): Ast.TypeOperator => new Ast.TypeOperator({ operator: "keyof", type })

/** A reference to a binding. */
export const ident = (text: string): Ast.IdentifierReference => new Ast.IdentifierReference({ name: id(text) })

export const num = (value: number): Literal.NumericLiteral => Literal.number(value)
export const str = (value: string): Literal.StringLiteral => Literal.string(value)

export const binary = (
  left: Ast.Expression,
  operator: Ast.BinaryOperator,
  right: Ast.Expression
): Ast.BinaryExpression => new Ast.BinaryExpression({ left, operator, right })

export const prefix = (operator: Ast.PrefixUnaryOperator, operand: Ast.Expression): Ast.PrefixUnaryExpression =>
  new Ast.PrefixUnaryExpression({ operator, operand })

/** A call of a name or an expression. */
export const call = (
  callee: string | Ast.Expression,
  ...args: ReadonlyArray<Ast.Expression | Ast.SpreadElement>
): Ast.CallExpression =>
  new Ast.CallExpression({ expression: String.isString(callee) ? ident(callee) : callee, arguments: args })

/** `object.name`; the name may be reserved. */
export const dot = (object: Ast.Expression, member: string, isOptional = false): Ast.PropertyAccessExpression =>
  new Ast.PropertyAccessExpression({ expression: object, name: name(member), isOptional })

export const arrow = (parameters: ReadonlyArray<Ast.Parameter>, body: Ast.Expression | Ast.Block): Ast.ArrowFunction =>
  new Ast.ArrowFunction({ parameters, body })

export const block = (...statements: ReadonlyArray<Ast.Statement>): Ast.Block => new Ast.Block({ statements })

export const expr = (expression: Ast.Expression): Ast.ExpressionStatement => new Ast.ExpressionStatement({ expression })

export const ret = (expression?: Ast.Expression): Ast.ReturnStatement =>
  expression === undefined ? new Ast.ReturnStatement({}) : new Ast.ReturnStatement({ expression })

/** `const name = value`, or another kind. */
export const declare = (
  text: string | Ast.BindingName,
  initializer?: Ast.Expression,
  kind: Ast.VariableKind = "const"
): Ast.VariableStatement => {
  const bound = String.isString(text) ? id(text) : text
  return new Ast.VariableStatement({
    declarationList: new Ast.VariableDeclarationList({
      kind,
      declarations: [
        initializer === undefined
          ? new Ast.VariableDeclaration({ name: bound })
          : new Ast.VariableDeclaration({ name: bound, initializer })
      ]
    })
  })
}

export const objectLiteral = (...properties: ReadonlyArray<Ast.ObjectLiteralElement>): Ast.ObjectLiteralExpression =>
  new Ast.ObjectLiteralExpression({ properties })

export const property = (key: string, initializer: Ast.Expression): Ast.PropertyAssignment =>
  new Ast.PropertyAssignment({ name: name(key), initializer })
