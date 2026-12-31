// Each operation written in primitives: what the driver lowers when a
// language's handler declines.
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Ast from "../Ast.ts"
import * as Type from "../Type.ts"

export interface Desugared {
  readonly statements: ReadonlyArray<Ast.Stmt>
  readonly value: Ast.Expr
}

const elementType = (source: Ast.Expr): Type.Type => {
  const type = Ast.typeOf(source)
  return Type.isSequence(type) ? type.element : type
}

// The lambda's `n`th parameter, which the loop binds in its place; a fresh
// variable if the lambda takes too few.
const parameter = (fn: Ast.Lambda, count: number, hint: string, type: Type.Type): Ast.Variable =>
  Option.getOrElse(Array.get(fn.parameters, count), () => Ast.variable(hint, type))

// A source read more than once (indexed in a loop, or after the initial
// value) is first bound to a variable, unless it is one.
const bindSource = (source: Ast.Expr): readonly [ReadonlyArray<Ast.Stmt>, Ast.Expr] => {
  if (Predicate.isTagged(source, "Variable")) {
    return [[], source]
  }
  const bound = Ast.variable("source", Ast.typeOf(source))
  return [[Ast.define(bound, source)], bound]
}

export const map = (node: Ast.Map): Desugared => {
  const type = Ast.typeOf(node)
  const sourceType = Ast.typeOf(node.source)
  const variable = parameter(node.fn, 0, "element", elementType(node.source))
  const result = Ast.variable("mapped", type)
  if (Predicate.isTagged(sourceType, "Array")) {
    const [bind, source] = bindSource(node.source)
    const variableResult = Ast.variable("i", Type.uint32)
    return {
      statements: [
        ...bind,
        Ast.declare(result, Ast.zero(type)),
        Ast.forRange(variableResult, sourceType.length, [
          Ast.define(variable, Ast.index(source, variableResult)),
          Ast.assign(Ast.index(result, variableResult), node.fn.body)
        ])
      ],
      value: result
    }
  }
  return {
    statements: [
      Ast.declare(result, Ast.zero(type)),
      Ast.forEach(variable, node.source, [Ast.append(result, node.fn.body)])
    ],
    value: result
  }
}

export const filter = (node: Ast.Filter): Desugared => {
  const type = Ast.typeOf(node)
  const variable = parameter(node.predicate, 0, "element", elementType(node.source))
  const result = Ast.variable("filtered", type)
  return {
    statements: [
      Ast.declare(result, Ast.zero(type)),
      Ast.forEach(variable, node.source, [Ast.when(node.predicate.body, [Ast.append(result, variable)])])
    ],
    value: result
  }
}

export const fold = (node: Ast.Fold): Desugared => {
  const [bind, source] = bindSource(node.source)
  const accumulator = parameter(node.fn, 0, "accumulator", Ast.typeOf(node.initial))
  const variable = parameter(node.fn, 1, "element", elementType(node.source))
  return {
    statements: [
      ...bind,
      Ast.declare(accumulator, node.initial),
      Ast.forEach(variable, source, [Ast.assign(accumulator, node.fn.body)])
    ],
    value: accumulator
  }
}

export const iterate = (node: Ast.Iterate): ReadonlyArray<Ast.Stmt> => [
  Ast.forEach(parameter(node.fn, 0, "element", elementType(node.source)), node.source, [Ast.expression(node.fn.body)])
]
