/**
 * Lowers abstract operations into Swift: `Sequence` methods where Swift has
 * them, and the shared loop desugaring where it doesn't. The only module of
 * this package that depends on the abstract package.
 *
 * @since 0.0.0
 */
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import type * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import type * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
import type * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import type * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Ast from "./Ast.ts"
import * as Identifier from "./Identifier.ts"

/**
 * What Swift 6 can express, in the shared vocabulary.
 *
 * @since 0.0.0
 * @category capabilities
 */
export const capabilities: Capability.CapabilitySet = Capability.allExcept(["untaggedUnions"])

// Building blocks -------------------------------------------------------------

// A standard library name, known to be a valid identifier.
const known = (name: string): CoreIdentifier.Identifier =>
  new CoreIdentifier.Identifier({ language: Identifier.rules.language, name, text: name })

const named = (name: string): Ast.Expr => Ast.reference(known(name))

const method = (receiver: Ast.Expr, name: string, args: ReadonlyArray<Ast.Expr>, trailing?: Ast.ClosureExpr) =>
  Ast.call(Ast.member(receiver, known(name)), args, trailing)

const pattern = (name: CoreIdentifier.Identifier): Ast.Pattern => new Ast.IdentifierPattern({ identifier: name })

// A closure body: its statements, then its value, returned explicitly only
// when there are statements before it.
const closureBody = (body: Lowerer.Lowered<Ast.Stmt, Ast.Expr>): ReadonlyArray<Ast.Stmt> =>
  Array.match(body.statements, {
    onEmpty: () => [Ast.stmt(body.value)],
    onNonEmpty: (statements) => [...statements, new Ast.ReturnStmt({ expression: body.value })]
  })

const closure = (
  fn: Lowerer.LoweredLambda<Ast.Stmt, Ast.Expr, Ast.Type>,
  statements: ReadonlyArray<Ast.Stmt> = closureBody(fn.body)
): Ast.ClosureExpr =>
  new Ast.ClosureExpr({
    signature: new Ast.ClosureSignature({
      parameters: Array.map(fn.parameters, (parameter) => new Ast.ClosureParameter({ firstName: parameter.name }))
    }),
    statements
  })

// Evaluates an expression for its effects, discarding its value: every
// abstract expression has one, and Swift warns about an unused result.
const discard = (expression: Ast.Expr): Ast.Stmt =>
  Ast.stmt(Ast.infix(new Ast.DiscardAssignmentExpr({}), "=", expression))

// Types and literals ------------------------------------------------------------

const typeNamed = (name: string): Ast.Type => Ast.typeNamed(known(name))

const lowerType = (type: Type.Type, lower: (type: Type.Type) => Ast.Type): Ast.Type =>
  Match.value(type).pipe(
    Match.tagsExhaustive({
      Bool: () => typeNamed("Bool"),
      Int32: () => typeNamed("Int32"),
      UInt32: () => typeNamed("UInt32"),
      Int64: () => typeNamed("Int64"),
      Float32: () => typeNamed("Float"),
      Float64: () => typeNamed("Double"),
      String: () => typeNamed("String"),
      // Swift arrays don't carry their length.
      Array: (node): Ast.Type => new Ast.ArrayType({ element: lower(node.element) }),
      List: (node): Ast.Type => new Ast.ArrayType({ element: lower(node.element) }),
      Optional: (node): Ast.Type => new Ast.OptionalType({ wrappedType: lower(node.element) }),
      Function: (node): Ast.Type =>
        new Ast.FunctionType({
          parameters: Array.map(node.parameters, (parameter) => new Ast.TupleTypeElement({ type: lower(parameter) })),
          returnType: lower(node.result)
        })
    })
  )

const isFloat = (type: Type.Type): boolean => Predicate.isTagged(type, "Float32") || Predicate.isTagged(type, "Float64")

const literal = (value: CoreLiteral.Literal, type: Type.Type): Ast.Expr =>
  Match.value(value).pipe(
    Match.tagsExhaustive({
      IntegerLiteral: (node) => (isFloat(type) ? Ast.float(Number(node.value)) : Ast.integer(node.value)),
      FloatLiteral: (node) => Ast.float(node.value),
      BooleanLiteral: (node) => Ast.boolean(node.value),
      CharLiteral: (node) => Ast.string([node.value]),
      StringLiteral: (node) => Ast.string([node.value])
    })
  )

const zero = (type: Type.Type, zeroOf: (type: Type.Type) => Ast.Expr): Ast.Expr =>
  Match.value(type).pipe(
    Match.tag("Bool", () => Ast.boolean(false)),
    Match.tag("Int32", "UInt32", "Int64", () => Ast.integer(0n)),
    Match.tag("Float32", "Float64", () => Ast.float(0)),
    Match.tag("String", () => Ast.string([])),
    Match.tag("List", (): Ast.Expr => new Ast.ArrayExpr({ elements: [] })),
    Match.tag("Optional", () => Ast.nil),
    Match.tag("Array", (node) =>
      Ast.call(named("Array"), [
        [known("repeating"), zeroOf(node.element)],
        [known("count"), Ast.integer(BigInt(node.length))]
      ])
    ),
    // No function has a zero value; lowering has already reported it.
    Match.tag("Function", () => Ast.call(named("fatalError"))),
    Match.exhaustive
  )

// Operations ------------------------------------------------------------------

type Context = Lowerer.OperationContext<Ast.Stmt, Ast.Expr, Ast.Type>

const hasParameters = (fn: Abstract.Lambda, count: number) => Array.length(fn.parameters) === count

const map = (node: Abstract.Map, context: Context): Option.Option<Ast.Expr> =>
  hasParameters(node.fn, 1)
    ? Option.some(method(context.lower(node.source), "map", [], closure(context.lambda(node.fn))))
    : Option.none()

const filter = (node: Abstract.Filter, context: Context): Option.Option<Ast.Expr> =>
  hasParameters(node.predicate, 1)
    ? Option.some(method(context.lower(node.source), "filter", [], closure(context.lambda(node.predicate))))
    : Option.none()

const fold = (node: Abstract.Fold, context: Context): Option.Option<Ast.Expr> => {
  if (!hasParameters(node.fn, 2)) {
    return Option.none()
  }
  const operands = context.lowerAll([node.source, node.initial])
  const fn = context.lambda(node.fn)
  return Option.map(Option.all([Array.get(operands, 0), Array.get(operands, 1)]), ([source, initial]) =>
    method(source, "reduce", [initial], closure(fn))
  )
}

const iterate = (node: Abstract.Iterate, context: Context): Option.Option<ReadonlyArray<Ast.Stmt>> => {
  if (!hasParameters(node.fn, 1)) {
    return Option.none()
  }
  const source = context.lower(node.source)
  const fn = context.lambda(node.fn)
  return Option.some([
    Ast.stmt(method(source, "forEach", [], closure(fn, [...fn.body.statements, discard(fn.body.value)])))
  ])
}

/**
 * The Swift {@link Lowerer.Lowerer}. `map`, `filter`, `fold` and `iterate`
 * become `Sequence` methods with trailing closures (`fold` is `reduce`).
 * Both `Array` and `List` lower to Swift arrays.
 *
 * @since 0.0.0
 * @category lowering
 */
export const lowerer: Lowerer.Lowerer<Ast.Stmt, Ast.Expr, Ast.Type> = {
  language: Identifier.rules.language,
  identifier: Identifier.make,
  type: lowerType,
  variable: (name) => Ast.reference(name),
  literal,
  zero: (type, zeroOf) => zero(type, zeroOf),
  lambda: (fn) =>
    new Ast.ClosureExpr({
      signature: new Ast.ClosureSignature({
        parameters: Array.map(
          fn.parameters,
          (parameter) => new Ast.ClosureParameter({ firstName: parameter.name, type: parameter.lowered })
        ),
        returnType: fn.result
      }),
      statements: closureBody(fn.body)
    }),
  call: (callee, args) => Ast.call(callee, args),
  // Swift indexes with `Int`.
  index: (sequence, index) =>
    new Ast.SubscriptCallExpr({
      calledExpression: sequence,
      arguments: [new Ast.LabeledExpr({ expression: Ast.call(named("Int"), [index]) })]
    }),
  unary: (operator, expression) => new Ast.PrefixOperatorExpr({ operator, expression }),
  binary: (operator, left, right) => Ast.infix(left, operator, right),
  conditional: (condition, thenExpression, elseExpression) =>
    new Ast.TernaryExpr({ condition, thenExpression, elseExpression }),
  let: (binder, initializer) =>
    new Ast.VariableDecl({
      bindingSpecifier: "let",
      bindings: [new Ast.PatternBinding({ pattern: pattern(binder.name), typeAnnotation: binder.lowered, initializer })]
    }),
  var: (binder, value) =>
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [
        Option.match(value, {
          onNone: () => new Ast.PatternBinding({ pattern: pattern(binder.name), typeAnnotation: binder.lowered }),
          onSome: (initializer) =>
            new Ast.PatternBinding({ pattern: pattern(binder.name), typeAnnotation: binder.lowered, initializer })
        })
      ]
    }),
  assign: (target, value) => Ast.stmt(Ast.infix(target, "=", value)),
  forEach: (binder, sequence, body) => new Ast.ForStmt({ pattern: pattern(binder.name), sequence, body }),
  forRange: (binder, count, body) =>
    new Ast.ForStmt({
      pattern: pattern(binder.name),
      sequence: Ast.infix(Ast.integer(0n), "..<", Ast.call(named("UInt32"), [Ast.integer(BigInt(count))])),
      body
    }),
  if: (condition, body, whenFalse) =>
    Ast.stmt(
      Array.match(whenFalse, {
        onEmpty: () => new Ast.IfExpr({ conditions: [condition], body }),
        onNonEmpty: (statements) => new Ast.IfExpr({ conditions: [condition], body, elseBody: { statements } })
      })
    ),
  append: (list, value) => Ast.stmt(method(list, "append", [value])),
  expression: discard,
  operations: {
    Map: map,
    Filter: filter,
    Fold: fold,
    Iterate: iterate
  }
}
