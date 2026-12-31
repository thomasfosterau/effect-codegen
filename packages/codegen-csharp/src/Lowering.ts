/**
 * Lowers abstract operations into C#: LINQ and `foreach` where C# has them,
 * and the shared loop desugaring where it doesn't. The only module of this
 * package that depends on the abstract package.
 *
 * @since 0.0.0
 */
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import type * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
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
 * What C# 14 can express, in the shared vocabulary.
 *
 * @since 0.0.0
 * @category capabilities
 */
export const capabilities: Capability.CapabilitySet = Capability.allExcept(["untaggedUnions"])

// Building blocks -------------------------------------------------------------

// A library name, known to be a valid identifier.
const known = (name: string): CoreIdentifier.Identifier =>
  new CoreIdentifier.Identifier({ language: Identifier.rules.language, name, text: name })

const reference = (name: CoreIdentifier.Identifier): Ast.IdentifierName => new Ast.IdentifierName({ identifier: name })

const argument = (expression: Ast.Expression): Ast.Argument => new Ast.Argument({ refKind: "none", expression })

const method = (receiver: Ast.Expression, name: string, args: ReadonlyArray<Ast.Expression>): Ast.Invocation =>
  new Ast.Invocation({
    expression: new Ast.MemberAccess({ expression: receiver, operator: ".", name: reference(known(name)) }),
    arguments: Array.map(args, argument)
  })

const generic = (name: string, args: Array.NonEmptyReadonlyArray<Ast.Type>): Ast.QualifiedName =>
  new Ast.QualifiedName({
    left: qualified("System", "Collections", "Generic"),
    right: new Ast.GenericName({ identifier: known(name), typeArguments: args })
  })

const qualified = (first: string, ...rest: ReadonlyArray<string>): Ast.Name =>
  Array.reduce(
    rest,
    reference(known(first)),
    (left: Ast.Name, part): Ast.Name => new Ast.QualifiedName({ left, right: reference(known(part)) })
  )

// Expressions C# accepts as statements; anything else is discarded with `_ =`.
const isStatementExpression = (expression: Ast.Expression): boolean =>
  Predicate.isTagged(expression, "Invocation") ||
  Predicate.isTagged(expression, "Assignment") ||
  Predicate.isTagged(expression, "ObjectCreation") ||
  Predicate.isTagged(expression, "Await")

const discard = (expression: Ast.Expression): Ast.Statement =>
  new Ast.ExpressionStatement({
    expression: isStatementExpression(expression)
      ? expression
      : new Ast.Assignment({ left: reference(known("_")), operator: "=", right: expression })
  })

// A lambda body: its value alone, or a block returning it after its statements.
const lambdaBody = (body: Lowerer.Lowered<Ast.Statement, Ast.Expression>): Ast.Block | Ast.Expression =>
  Array.match(body.statements, {
    onEmpty: () => body.value,
    onNonEmpty: (statements) =>
      new Ast.Block({ statements: [...statements, new Ast.Return({ expression: body.value })] })
  })

// A lambda whose parameter types C# infers from the LINQ method it's passed to.
const untypedLambda = (fn: Lowerer.LoweredLambda<Ast.Statement, Ast.Expression, Ast.Type>): Ast.Lambda =>
  new Ast.Lambda({
    parameters: Array.map(fn.parameters, (parameter) => new Ast.Parameter({ identifier: parameter.name })),
    body: lambdaBody(fn.body)
  })

const block = (statements: ReadonlyArray<Ast.Statement>): Ast.Block => new Ast.Block({ statements })

// Types and literals ------------------------------------------------------------

const predefined = (keyword: Ast.PredefinedKeyword): Ast.PredefinedType => new Ast.PredefinedType({ keyword })

const lowerType = (type: Type.Type, lower: (type: Type.Type) => Ast.Type): Ast.Type =>
  Match.value(type).pipe(
    Match.tagsExhaustive({
      Bool: () => predefined("bool"),
      Int32: () => predefined("int"),
      UInt32: () => predefined("uint"),
      Int64: () => predefined("long"),
      Float32: () => predefined("float"),
      Float64: () => predefined("double"),
      String: () => predefined("string"),
      // C# arrays don't carry their length.
      Array: (node): Ast.Type => new Ast.ArrayType({ elementType: lower(node.element), ranks: [1] }),
      List: (node): Ast.Type => generic("List", [lower(node.element)]),
      // C# has no `T??`: an optional optional is one optional.
      Optional: (node): Ast.Type => {
        const element = lower(node.element)
        return Predicate.isTagged(element, "NullableType") ? element : new Ast.NullableType({ elementType: element })
      },
      Function: (node): Ast.Type =>
        new Ast.QualifiedName({
          left: reference(known("System")),
          right: new Ast.GenericName({
            identifier: known("Func"),
            typeArguments: Array.append(Array.map(node.parameters, lower), lower(node.result))
          })
        })
    })
  )

const integerSuffix = (type: Type.Type): Literal.IntegerSuffix =>
  Predicate.isTagged(type, "UInt32") ? "U" : Predicate.isTagged(type, "Int64") ? "L" : "none"

const real = (value: number, type: Type.Type): Ast.Expression =>
  Literal.real(value, { type: Predicate.isTagged(type, "Float32") ? "float" : "double" })

const isFloat = (type: Type.Type): boolean => Predicate.isTagged(type, "Float32") || Predicate.isTagged(type, "Float64")

const literal = (value: CoreLiteral.Literal, type: Type.Type): Ast.Expression =>
  Match.value(value).pipe(
    Match.tagsExhaustive({
      IntegerLiteral: (node): Ast.Expression =>
        isFloat(type) ? real(Number(node.value), type) : Literal.integer(node.value, { suffix: integerSuffix(type) }),
      FloatLiteral: (node) => real(node.value, type),
      BooleanLiteral: (node): Ast.Expression => Literal.boolean(node.value),
      CharLiteral: (node): Ast.Expression => Literal.string(node.value),
      StringLiteral: (node): Ast.Expression => Literal.string(node.value)
    })
  )

// `new T[n]` fills an array with C#'s defaults, which are the abstract zeros
// for everything but strings, lists and functions.
const defaultIsZero = (type: Type.Type): boolean =>
  !(Predicate.isTagged(type, "String") || Predicate.isTagged(type, "List") || Predicate.isTagged(type, "Function"))

const zero = (
  type: Type.Type,
  zeroOf: (type: Type.Type) => Ast.Expression,
  typeOf: (type: Type.Type) => Ast.Type
): Ast.Expression =>
  Match.value(type).pipe(
    Match.tag("Bool", (): Ast.Expression => Literal.boolean(false)),
    Match.tag("Int32", "UInt32", "Int64", (node): Ast.Expression =>
      Literal.integer(0n, { suffix: integerSuffix(node) })
    ),
    Match.tag("Float32", "Float64", (node) => real(0, node)),
    Match.tag("String", (): Ast.Expression => Literal.string("")),
    Match.tag("List", (node): Ast.Expression => new Ast.ObjectCreation({ type: typeOf(node), arguments: [] })),
    Match.tag("Optional", (): Ast.Expression => Literal.nullConstant),
    Match.tag("Array", (node): Ast.Expression => {
      const element = typeOf(node.element)
      return defaultIsZero(node.element)
        ? new Ast.ArrayCreation({
            type: new Ast.ArrayType({ elementType: element, ranks: [1] }),
            sizes: [Literal.integer(BigInt(node.length))]
          })
        : method(
            method(
              method(qualified("System", "Linq", "Enumerable"), "Range", [
                Literal.integer(0n),
                Literal.integer(BigInt(node.length))
              ]),
              "Select",
              [
                new Ast.Lambda({
                  parameters: [new Ast.Parameter({ identifier: known("_") })],
                  body: zeroOf(node.element)
                })
              ]
            ),
            "ToArray",
            []
          )
    }),
    // No function has a zero value; lowering has already reported it.
    Match.tag("Function", (): Ast.Expression => new Ast.PostfixUnary({ operator: "!", operand: Literal.nullConstant })),
    Match.exhaustive
  )

// Operations ------------------------------------------------------------------

type Context = Lowerer.OperationContext<Ast.Statement, Ast.Expression, Ast.Type>

const hasParameters = (fn: Abstract.Lambda, count: number) => Array.length(fn.parameters) === count

// LINQ yields a sequence; the abstract result is an array or a list.
const collect = (sequence: Ast.Expression, asArray: boolean): Ast.Expression =>
  method(sequence, asArray ? "ToArray" : "ToList", [])

const isArray = (expression: Abstract.Expr): boolean => Predicate.isTagged(Abstract.typeOf(expression), "Array")

const map = (node: Abstract.Map, context: Context): Option.Option<Ast.Expression> =>
  hasParameters(node.fn, 1)
    ? Option.some(
        collect(
          method(context.lower(node.source), "Select", [untypedLambda(context.lambda(node.fn))]),
          isArray(node.source)
        )
      )
    : Option.none()

const filter = (node: Abstract.Filter, context: Context): Option.Option<Ast.Expression> =>
  hasParameters(node.predicate, 1)
    ? Option.some(
        collect(method(context.lower(node.source), "Where", [untypedLambda(context.lambda(node.predicate))]), false)
      )
    : Option.none()

const fold = (node: Abstract.Fold, context: Context): Option.Option<Ast.Expression> => {
  if (!hasParameters(node.fn, 2)) {
    return Option.none()
  }
  const operands = context.lowerAll([node.source, node.initial])
  const fn = context.lambda(node.fn)
  return Option.map(Option.all([Array.get(operands, 0), Array.get(operands, 1)]), ([source, initial]) =>
    method(source, "Aggregate", [initial, untypedLambda(fn)])
  )
}

const iterate = (node: Abstract.Iterate, context: Context): Option.Option<ReadonlyArray<Ast.Statement>> => {
  if (!hasParameters(node.fn, 1)) {
    return Option.none()
  }
  const source = context.lower(node.source)
  const fn = context.lambda(node.fn)
  return Option.map(Array.head(fn.parameters), (parameter) => [
    new Ast.ForEach({
      isAwait: false,
      type: "var",
      designation: parameter.name,
      expression: source,
      statement: block([...fn.body.statements, discard(fn.body.value)])
    })
  ])
}

const local = (binder: Lowerer.Binder<Ast.Type>, initializer: Ast.Expression): Ast.LocalDeclaration =>
  new Ast.LocalDeclaration({
    kind: "plain",
    declaration: new Ast.VariableDeclaration({
      type: binder.lowered,
      variables: [new Ast.VariableDeclarator({ identifier: binder.name, initializer })]
    })
  })

/**
 * The C# {@link Lowerer.Lowerer}. `map` and `filter` become LINQ `Select`
 * and `Where` collected with `ToArray` or `ToList`, `fold` becomes
 * `Aggregate`, and `iterate` a `foreach` loop. Lowered code calls LINQ as
 * extension methods, so it needs `using System.Linq;`, which .NET's implicit
 * usings provide. Arrays lower to C# arrays and lists to `List<T>`.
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
  zero,
  lambda: (fn) =>
    new Ast.Lambda({
      returnType: fn.result,
      parameters: Array.map(
        fn.parameters,
        (parameter) => new Ast.Parameter({ type: parameter.lowered, identifier: parameter.name })
      ),
      body: lambdaBody(fn.body)
    }),
  call: (callee, args) => new Ast.Invocation({ expression: callee, arguments: Array.map(args, argument) }),
  // A list's indexer takes an `int`.
  index: (sequence, index) =>
    new Ast.ElementAccess({
      expression: sequence,
      isConditional: false,
      arguments: [argument(new Ast.Cast({ type: predefined("int"), expression: index }))]
    }),
  unary: (operator, operand) => new Ast.PrefixUnary({ operator, operand }),
  binary: (operator, left, right) => new Ast.Binary({ left, operator, right }),
  conditional: (condition, whenTrue, whenFalse) => new Ast.Conditional({ condition, whenTrue, whenFalse }),
  let: local,
  // `default` keeps every variable definitely assigned, whatever path assigns it.
  var: (binder, value) =>
    local(
      binder,
      Option.getOrElse(value, (): Ast.Expression => new Ast.Default({}))
    ),
  assign: (target, value) =>
    new Ast.ExpressionStatement({ expression: new Ast.Assignment({ left: target, operator: "=", right: value }) }),
  forEach: (binder, source, body) =>
    new Ast.ForEach({
      isAwait: false,
      type: binder.lowered,
      designation: binder.name,
      expression: source,
      statement: block(body)
    }),
  forRange: (binder, count, body) =>
    new Ast.For({
      initializer: new Ast.VariableDeclaration({
        type: binder.lowered,
        variables: [new Ast.VariableDeclarator({ identifier: binder.name, initializer: Literal.integer(0n) })]
      }),
      condition: new Ast.Binary({ left: reference(binder.name), operator: "<", right: Literal.integer(BigInt(count)) }),
      incrementors: [new Ast.PostfixUnary({ operator: "++", operand: reference(binder.name) })],
      statement: block(body)
    }),
  if: (condition, whenTrue, whenFalse) =>
    Array.match(whenFalse, {
      onEmpty: () => new Ast.If({ condition, statement: block(whenTrue) }),
      onNonEmpty: (statements) => new Ast.If({ condition, statement: block(whenTrue), else: block(statements) })
    }),
  append: (list, value) => new Ast.ExpressionStatement({ expression: method(list, "Add", [value]) }),
  expression: discard,
  operations: {
    Map: map,
    Filter: filter,
    Fold: fold,
    Iterate: iterate
  }
}
