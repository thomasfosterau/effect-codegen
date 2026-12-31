/**
 * Lowers abstract operations into TypeScript: array methods where they fit,
 * and the shared loop desugaring where they don't. The only module of this
 * package that depends on the abstract package.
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
import * as Literal from "./Literal.ts"

/**
 * What TypeScript can express, in the shared vocabulary: everything but a
 * 16-bit float, which has no type.
 *
 * @since 0.0.0
 * @category capabilities
 */
export const capabilities: Capability.CapabilitySet = Capability.allExcept(["float16"])

// Building blocks -------------------------------------------------------------

// A standard library name, known to be a valid identifier.
const known = (name: string): CoreIdentifier.Identifier =>
  new CoreIdentifier.Identifier({ language: Identifier.rules.language, name, text: name })

const reference = (name: CoreIdentifier.Identifier): Ast.Expression => new Ast.IdentifierReference({ name })

const named = (name: string): Ast.Expression => reference(known(name))

const call = (callee: Ast.Expression, args: ReadonlyArray<Ast.Expression>): Ast.Expression =>
  new Ast.CallExpression({ expression: callee, arguments: args })

const member = (object: Ast.Expression, name: string): Ast.Expression =>
  new Ast.PropertyAccessExpression({ expression: object, name: known(name) })

const method = (receiver: Ast.Expression, name: string, args: ReadonlyArray<Ast.Expression>): Ast.Expression =>
  call(member(receiver, name), args)

const statement = (expression: Ast.Expression): Ast.Statement => new Ast.ExpressionStatement({ expression })

const block = (statements: ReadonlyArray<Ast.Statement>): Ast.Block => new Ast.Block({ statements })

const variables = (
  kind: Ast.VariableKind,
  binder: Lowerer.Binder<Ast.Type>,
  initializer: Option.Option<Ast.Expression>
): Ast.VariableStatement =>
  new Ast.VariableStatement({
    declarationList: new Ast.VariableDeclarationList({
      kind,
      declarations: [
        Option.match(initializer, {
          onNone: () => new Ast.VariableDeclaration({ name: binder.name, type: binder.lowered }),
          onSome: (value) =>
            new Ast.VariableDeclaration({ name: binder.name, type: binder.lowered, initializer: value })
        })
      ]
    })
  })

// An arrow function's body: its value, or a block that returns it after the
// statements it needs.
const arrowBody = (body: Lowerer.Lowered<Ast.Statement, Ast.Expression>): Ast.Block | Ast.Expression =>
  Array.match(body.statements, {
    onEmpty: () => body.value,
    onNonEmpty: (statements) => block([...statements, new Ast.ReturnStatement({ expression: body.value })])
  })

// An arrow function for an array method, whose parameter types TypeScript
// infers from the array.
const callback = (fn: Lowerer.LoweredLambda<Ast.Statement, Ast.Expression, Ast.Type>): Ast.Expression =>
  new Ast.ArrowFunction({
    parameters: Array.map(fn.parameters, (parameter) => new Ast.Parameter({ name: parameter.name })),
    body: arrowBody(fn.body)
  })

// Types and literals ------------------------------------------------------------

const keyword = (word: Ast.TypeKeyword): Ast.Type => new Ast.KeywordType({ keyword: word })

const lowerType = (type: Type.Type, lower: (type: Type.Type) => Ast.Type): Ast.Type =>
  Match.value(type).pipe(
    Match.tagsExhaustive({
      Bool: () => keyword("boolean"),
      Int32: () => keyword("number"),
      UInt32: () => keyword("number"),
      Int64: () => keyword("bigint"),
      Float32: () => keyword("number"),
      Float64: () => keyword("number"),
      String: () => keyword("string"),
      // Arrays don't carry their length.
      Array: (node): Ast.Type => new Ast.ArrayType({ elementType: lower(node.element) }),
      List: (node): Ast.Type => new Ast.ArrayType({ elementType: lower(node.element) }),
      Optional: (node): Ast.Type => new Ast.UnionType({ types: [lower(node.element), keyword("undefined")] }),
      Function: (node): Ast.Type =>
        new Ast.FunctionType({
          parameters: Array.map(
            node.parameters,
            (parameter, index) => new Ast.Parameter({ name: known(`arg${index}`), type: lower(parameter) })
          ),
          type: lower(node.result)
        })
    })
  )

const isBigInt = (type: Type.Type): boolean => Predicate.isTagged(type, "Int64")

const isSmallInteger = (type: Type.Type): boolean =>
  Predicate.isTagged(type, "Int32") || Predicate.isTagged(type, "UInt32")

const literal = (value: CoreLiteral.Literal, type: Type.Type): Ast.Expression =>
  Match.value(value).pipe(
    Match.tagsExhaustive({
      IntegerLiteral: (node): Ast.Expression =>
        isBigInt(type) ? Literal.bigint(node.value) : Literal.number(Number(node.value)),
      FloatLiteral: (node): Ast.Expression => Literal.number(node.value),
      BooleanLiteral: (node): Ast.Expression => Literal.boolean(node.value),
      CharLiteral: (node): Ast.Expression => Literal.string(node.value),
      StringLiteral: (node): Ast.Expression => Literal.string(node.value)
    })
  )

const undefinedValue = named("undefined")

const zero = (type: Type.Type, zeroOf: (type: Type.Type) => Ast.Expression): Ast.Expression =>
  Match.value(type).pipe(
    Match.tag("Bool", (): Ast.Expression => Literal.boolean(false)),
    Match.tag("Int32", "UInt32", "Float32", "Float64", (): Ast.Expression => Literal.number(0)),
    Match.tag("Int64", (): Ast.Expression => Literal.bigint(0n)),
    Match.tag("String", (): Ast.Expression => Literal.string("")),
    Match.tag("List", (): Ast.Expression => new Ast.ArrayLiteralExpression({ elements: [] })),
    Match.tag("Optional", () => undefinedValue),
    Match.tag("Array", (node) =>
      method(named("Array"), "from", [
        new Ast.ObjectLiteralExpression({
          properties: [new Ast.PropertyAssignment({ name: known("length"), initializer: Literal.number(node.length) })]
        }),
        new Ast.ArrowFunction({ body: zeroOf(node.element) })
      ])
    ),
    // No function has a zero value; lowering has already reported it.
    Match.tag("Function", () => undefinedValue),
    Match.exhaustive
  )

const binaryOperators: Record<Abstract.BinaryOperator, Ast.BinaryOperator> = {
  "+": "+",
  "-": "-",
  "*": "*",
  "/": "/",
  "%": "%",
  "==": "===",
  "!=": "!==",
  "<": "<",
  "<=": "<=",
  ">": ">",
  ">=": ">=",
  "&&": "&&",
  "||": "||"
}

// `/` divides numbers as floats, so a 32-bit integer quotient is truncated;
// bigint division already truncates.
const binary = (
  operator: Abstract.BinaryOperator,
  left: Ast.Expression,
  right: Ast.Expression,
  operand: Type.Type
): Ast.Expression => {
  const expression = new Ast.BinaryExpression({ left, operator: binaryOperators[operator], right })
  return operator === "/" && isSmallInteger(operand) ? method(named("Math"), "trunc", [expression]) : expression
}

// Operations ------------------------------------------------------------------

type Context = Lowerer.OperationContext<Ast.Statement, Ast.Expression, Ast.Type>

// An array method takes a callback with as many parameters as the lambda
// has; any other lambda declines to the loop desugaring.
const whenArity = <A>(fn: Abstract.Lambda, arity: number, lower: () => A): Option.Option<A> =>
  Array.length(fn.parameters) === arity ? Option.some(lower()) : Option.none()

const arrayMethod = (
  name: string,
  source: Abstract.Expr,
  fn: Abstract.Lambda,
  context: Context
): Option.Option<Ast.Expression> =>
  whenArity(fn, 1, () => method(context.lower(source), name, [callback(context.lambda(fn))]))

// `reduce` takes the callback first and the initial value second, but the
// source is evaluated before the initial value.
const fold = (node: Abstract.Fold, context: Context): Option.Option<Ast.Expression> =>
  Option.flatMap(
    whenArity(node.fn, 2, () => ({
      operands: context.lowerAll([node.source, node.initial]),
      reducer: callback(context.lambda(node.fn))
    })),
    ({ operands, reducer }) =>
      Option.zipWith(Array.head(operands), Array.last(operands), (source, initial) =>
        method(source, "reduce", [reducer, initial])
      )
  )

const forOf = (
  binder: Lowerer.Binder<Ast.Type>,
  source: Ast.Expression,
  body: ReadonlyArray<Ast.Statement>
): Ast.Statement =>
  new Ast.ForOfStatement({
    initializer: new Ast.VariableDeclarationList({
      kind: "const",
      declarations: [new Ast.VariableDeclaration({ name: binder.name })]
    }),
    expression: source,
    statement: block(body)
  })

const iterate = (node: Abstract.Iterate, context: Context): Option.Option<ReadonlyArray<Ast.Statement>> =>
  Option.flatMap(
    whenArity(node.fn, 1, () => ({ source: context.lower(node.source), fn: context.lambda(node.fn) })),
    ({ source, fn }) =>
      Option.map(Array.head(fn.parameters), (element) => [
        forOf(element, source, [...fn.body.statements, statement(fn.body.value)])
      ])
  )

/**
 * The TypeScript {@link Lowerer.Lowerer}. `map` and `filter` become the
 * array methods, `fold` is `reduce` and `iterate` a `for…of` loop. `Array`
 * and `List` both lower to arrays, `Int64` to `bigint` and the other numbers
 * to `number`; integer division truncates, but 32-bit arithmetic doesn't
 * wrap on overflow.
 *
 * @since 0.0.0
 * @category lowering
 */
export const lowerer: Lowerer.Lowerer<Ast.Statement, Ast.Expression, Ast.Type> = {
  language: Identifier.rules.language,
  identifier: Identifier.make,
  type: lowerType,
  variable: reference,
  literal,
  zero: (type, zeroOf) => zero(type, zeroOf),
  lambda: (fn) =>
    new Ast.ArrowFunction({
      parameters: Array.map(
        fn.parameters,
        (parameter) => new Ast.Parameter({ name: parameter.name, type: parameter.lowered })
      ),
      type: fn.result,
      body: arrowBody(fn.body)
    }),
  call,
  index: (sequence, index) => new Ast.ElementAccessExpression({ expression: sequence, argumentExpression: index }),
  unary: (operator, operand) => new Ast.PrefixUnaryExpression({ operator, operand }),
  binary,
  conditional: (condition, whenTrue, whenFalse) => new Ast.ConditionalExpression({ condition, whenTrue, whenFalse }),
  let: (binder, value) => variables("const", binder, Option.some(value)),
  var: (binder, value) => variables("let", binder, value),
  assign: (target, value) => statement(new Ast.BinaryExpression({ left: target, operator: "=", right: value })),
  forEach: forOf,
  forRange: (binder, count, body) => {
    const index = reference(binder.name)
    return new Ast.ForStatement({
      initializer: new Ast.VariableDeclarationList({
        kind: "let",
        declarations: [new Ast.VariableDeclaration({ name: binder.name, initializer: Literal.number(0) })]
      }),
      condition: new Ast.BinaryExpression({ left: index, operator: "<", right: Literal.number(count) }),
      incrementor: new Ast.PostfixUnaryExpression({ operand: index, operator: "++" }),
      statement: block(body)
    })
  },
  if: (condition, whenTrue, whenFalse) =>
    Array.match(whenFalse, {
      onEmpty: () => new Ast.IfStatement({ expression: condition, thenStatement: block(whenTrue) }),
      onNonEmpty: (statements) =>
        new Ast.IfStatement({ expression: condition, thenStatement: block(whenTrue), elseStatement: block(statements) })
    }),
  append: (list, value) => statement(method(list, "push", [value])),
  expression: statement,
  operations: {
    Map: (node, context) => arrayMethod("map", node.source, node.fn, context),
    Filter: (node, context) => arrayMethod("filter", node.source, node.predicate, context),
    Fold: fold,
    Iterate: iterate
  }
}
