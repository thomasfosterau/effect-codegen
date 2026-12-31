/**
 * The abstract tree: language-neutral expressions and statements, from
 * primitives every language has to operations such as `map` and `fold` that
 * each language spells its own way. A tree refers to outside values only
 * through free {@link Variable}s, bound to target expressions when lowered.
 *
 * Trees aren't type-checked: {@link typeOf} trusts that operands agree.
 *
 * @since 0.0.0
 */
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Type from "./Type.ts"

const suspendExpr = Schema.suspend((): Schema.Schema<Expr> => Expr)
const suspendStmt = Schema.suspend((): Schema.Schema<Stmt> => Stmt)

// ---------------------------------------------------------------------------
// Primitive expressions
// ---------------------------------------------------------------------------

/**
 * A binder. `hint` suggests a name, which lowering may change to keep names
 * distinct; `id` tells apart variables with the same hint. Make one with
 * {@link variable}.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Variable extends Schema.TaggedClass<Variable, { readonly Variable: unique symbol }>()("Variable", {
  id: Schema.Int,
  hint: Schema.String,
  type: Type.Type
}) {}

/**
 * A literal of the given type, such as `2` as a `Float32`.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Literal extends Schema.TaggedClass<Literal, { readonly Literal: unique symbol }>()("Literal", {
  value: CoreLiteral.Literal,
  type: Type.Type
}) {}

/**
 * An anonymous function. Operations take one as their element function.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Lambda extends Schema.TaggedClass<Lambda, { readonly Lambda: unique symbol }>()("Lambda", {
  parameters: Schema.Array(Variable),
  body: suspendExpr
}) {}

/**
 * Applies a function, which may have effects: lowering keeps calls in order.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Call extends Schema.TaggedClass<Call, { readonly Call: unique symbol }>()("Call", {
  callee: suspendExpr,
  args: Schema.Array(suspendExpr)
}) {}

/**
 * An element of an array or list, by a `UInt32` or `Int32` index.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Index extends Schema.TaggedClass<Index, { readonly Index: unique symbol }>()("Index", {
  sequence: suspendExpr,
  index: suspendExpr
}) {}

/**
 * The prefix operators: numeric negation and logical not.
 *
 * @since 0.0.0
 * @category primitives
 */
export const UnaryOperator = Schema.Literals(["-", "!"])

/**
 * @since 0.0.0
 * @category primitives
 */
export type UnaryOperator = typeof UnaryOperator.Type

/**
 * @since 0.0.0
 * @category primitives
 */
export class Unary extends Schema.TaggedClass<Unary, { readonly Unary: unique symbol }>()("Unary", {
  operator: UnaryOperator,
  operand: suspendExpr
}) {}

/**
 * Arithmetic, comparison and short-circuiting logic.
 *
 * @since 0.0.0
 * @category primitives
 */
export const BinaryOperator = Schema.Literals(["+", "-", "*", "/", "%", "==", "!=", "<", "<=", ">", ">=", "&&", "||"])

/**
 * @since 0.0.0
 * @category primitives
 */
export type BinaryOperator = typeof BinaryOperator.Type

/**
 * @since 0.0.0
 * @category primitives
 */
export class Binary extends Schema.TaggedClass<Binary, { readonly Binary: unique symbol }>()("Binary", {
  operator: BinaryOperator,
  left: suspendExpr,
  right: suspendExpr
}) {}

/**
 * `condition ? whenTrue : whenFalse`, evaluating only the branch taken.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Conditional extends Schema.TaggedClass<Conditional, { readonly Conditional: unique symbol }>()(
  "Conditional",
  {
    condition: suspendExpr,
    whenTrue: suspendExpr,
    whenFalse: suspendExpr
  }
) {}

/**
 * The default value of a type: zero, `false`, the empty string or list,
 * absent, or an array of those. Loop desugarings start from it.
 *
 * @since 0.0.0
 * @category primitives
 */
export class Zero extends Schema.TaggedClass<Zero, { readonly Zero: unique symbol }>()("Zero", {
  type: Type.Type
}) {}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * Applies `fn` to each element of `source`. Over an `Array` the result is an
 * array of the same length; over a `List`, a list.
 *
 * @since 0.0.0
 * @category operations
 */
export class Map extends Schema.TaggedClass<Map, { readonly Map: unique symbol }>()("Map", {
  source: suspendExpr,
  fn: Lambda
}) {}

/**
 * The elements of `source` for which `predicate` holds, as a `List`.
 *
 * @since 0.0.0
 * @category operations
 */
export class Filter extends Schema.TaggedClass<Filter, { readonly Filter: unique symbol }>()("Filter", {
  source: suspendExpr,
  predicate: Lambda
}) {}

/**
 * Combines the elements of `source` from the left, starting with `initial`:
 * `fn` takes the accumulator, then the element.
 *
 * @since 0.0.0
 * @category operations
 */
export class Fold extends Schema.TaggedClass<Fold, { readonly Fold: unique symbol }>()("Fold", {
  source: suspendExpr,
  initial: suspendExpr,
  fn: Lambda
}) {}

/**
 * Any expression.
 *
 * @since 0.0.0
 * @category models
 */
export type Expr =
  | Variable
  | Literal
  | Lambda
  | Call
  | Index
  | Unary
  | Binary
  | Conditional
  | Zero
  | Map
  | Filter
  | Fold

/**
 * @since 0.0.0
 * @category models
 */
export const Expr: Schema.Schema<Expr> = Schema.Union([
  Variable,
  Literal,
  Lambda,
  Call,
  Index,
  Unary,
  Binary,
  Conditional,
  Zero,
  Map,
  Filter,
  Fold
])

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

/**
 * Binds `variable` to `value`, immutably.
 *
 * @since 0.0.0
 * @category statements
 */
export class Let extends Schema.TaggedClass<Let, { readonly Let: unique symbol }>()("Let", {
  variable: Variable,
  value: suspendExpr
}) {}

/**
 * Declares a mutable `variable`. Without `value`, it must be assigned before
 * it is read.
 *
 * @since 0.0.0
 * @category statements
 */
export class Var extends Schema.TaggedClass<Var, { readonly Var: unique symbol }>()("Var", {
  variable: Variable,
  value: Schema.optionalKey(suspendExpr)
}) {}

/**
 * Assigns to a `Var` or to an element of one.
 *
 * @since 0.0.0
 * @category statements
 */
export class Assign extends Schema.TaggedClass<Assign, { readonly Assign: unique symbol }>()("Assign", {
  target: Schema.Union([Variable, Index]),
  value: suspendExpr
}) {}

/**
 * Runs `body` once per element of `source`, bound to `variable`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForEach extends Schema.TaggedClass<ForEach, { readonly ForEach: unique symbol }>()("ForEach", {
  variable: Variable,
  source: suspendExpr,
  body: Schema.Array(suspendStmt)
}) {}

/**
 * Runs `body` with `variable`, a `UInt32`, counting from 0 up to `count`
 * exclusive.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForRange extends Schema.TaggedClass<ForRange, { readonly ForRange: unique symbol }>()("ForRange", {
  variable: Variable,
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  body: Schema.Array(suspendStmt)
}) {}

/**
 * @since 0.0.0
 * @category statements
 */
export class If extends Schema.TaggedClass<If, { readonly If: unique symbol }>()("If", {
  condition: suspendExpr,
  whenTrue: Schema.Array(suspendStmt),
  whenFalse: Schema.Array(suspendStmt)
}) {}

/**
 * Adds `value` to the end of a `List` variable.
 *
 * @since 0.0.0
 * @category statements
 */
export class Append extends Schema.TaggedClass<Append, { readonly Append: unique symbol }>()("Append", {
  list: Variable,
  value: suspendExpr
}) {}

/**
 * Evaluates an expression for its effects.
 *
 * @since 0.0.0
 * @category statements
 */
export class Expression extends Schema.TaggedClass<Expression, { readonly Expression: unique symbol }>()("Expression", {
  expression: suspendExpr
}) {}

/**
 * Applies `fn` to each element of `source` for its effects.
 *
 * @since 0.0.0
 * @category operations
 */
export class Iterate extends Schema.TaggedClass<Iterate, { readonly Iterate: unique symbol }>()("Iterate", {
  source: suspendExpr,
  fn: Lambda
}) {}

/**
 * Any statement.
 *
 * @since 0.0.0
 * @category models
 */
export type Stmt = Let | Var | Assign | ForEach | ForRange | If | Append | Expression | Iterate

/**
 * @since 0.0.0
 * @category models
 */
export const Stmt: Schema.Schema<Stmt> = Schema.Union([
  Let,
  Var,
  Assign,
  ForEach,
  ForRange,
  If,
  Append,
  Expression,
  Iterate
])

/**
 * The operations: the nodes a language may lower idiomatically, and which
 * otherwise desugar into primitives.
 *
 * @since 0.0.0
 * @category models
 */
export type Operation = Map | Filter | Fold | Iterate

// ---------------------------------------------------------------------------
// Types of expressions
// ---------------------------------------------------------------------------

const elementOf = (type: Type.Type): Type.Type =>
  Predicate.isTagged(type, "Array") || Predicate.isTagged(type, "List") || Predicate.isTagged(type, "Optional")
    ? type.element
    : type

const resultOf = (type: Type.Type): Type.Type => (Predicate.isTagged(type, "Function") ? type.result : type)

const comparisons: ReadonlyArray<BinaryOperator> = ["==", "!=", "<", "<=", ">", ">=", "&&", "||"]

/**
 * The type of an expression's value.
 *
 * @since 0.0.0
 * @category types
 */
export const typeOf: (expr: Expr) => Type.Type = Match.type<Expr>().pipe(
  Match.tagsExhaustive({
    Variable: (node) => node.type,
    Literal: (node) => node.type,
    Lambda: (node): Type.Type =>
      Type.fn(
        node.parameters.map((parameter) => parameter.type),
        typeOf(node.body)
      ),
    Call: (node) => resultOf(typeOf(node.callee)),
    Index: (node) => elementOf(typeOf(node.sequence)),
    Unary: (node) => typeOf(node.operand),
    Binary: (node) => (Array.contains(comparisons, node.operator) ? Type.bool : typeOf(node.left)),
    Conditional: (node) => typeOf(node.whenTrue),
    Zero: (node) => node.type,
    Map: (node): Type.Type => {
      const source = typeOf(node.source)
      const element = typeOf(node.fn.body)
      return Predicate.isTagged(source, "Array") ? Type.array(element, source.length) : Type.list(element)
    },
    Filter: (node) => Type.list(elementOf(typeOf(node.source))),
    Fold: (node) => typeOf(node.initial)
  })
)

/**
 * Whether evaluating `expr` may have effects, which only a {@link Call}
 * outside a lambda can. Lowering keeps such operands in order.
 *
 * @since 0.0.0
 * @category predicates
 */
export const hasEffects: (expr: Expr) => boolean = Match.type<Expr>().pipe(
  Match.tagsExhaustive({
    Variable: () => false,
    Literal: () => false,
    Lambda: () => false,
    Zero: () => false,
    Call: () => true,
    Index: (node) => hasEffects(node.sequence) || hasEffects(node.index),
    Unary: (node) => hasEffects(node.operand),
    Binary: (node) => hasEffects(node.left) || hasEffects(node.right),
    Conditional: (node) => hasEffects(node.condition) || hasEffects(node.whenTrue) || hasEffects(node.whenFalse),
    // The element function may call, once per element.
    Map: (node) => hasEffects(node.source) || hasEffects(node.fn.body),
    Filter: (node) => hasEffects(node.source) || hasEffects(node.predicate.body),
    Fold: (node) => hasEffects(node.source) || hasEffects(node.initial) || hasEffects(node.fn.body)
  })
)

// ---------------------------------------------------------------------------
// Constructors
// ---------------------------------------------------------------------------

let nextId = 0

/**
 * A new variable. Each call makes a distinct variable, even with the same
 * hint and type.
 *
 * @example
 * ```ts
 * import * as Ast from "@thomasfosterau/effect-codegen-abstract/Ast"
 * import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
 *
 * const xs = Ast.variable("xs", Type.array(Type.float32, 4))
 * const x = Ast.variable("x", Type.float32)
 * const doubled = Ast.map(xs, Ast.lambda([x], Ast.mul(x, Ast.float(2, Type.float32))))
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const variable = (hint: string, type: Type.Type): Variable => Variable.make({ id: nextId++, hint, type })

/**
 * An integer literal, an `Int32` unless `type` says otherwise.
 *
 * @since 0.0.0
 * @category constructors
 */
export const int = (value: number | bigint, type: Type.Numeric = Type.int32): Literal =>
  Literal.make({ value: new CoreLiteral.IntegerLiteral({ value: BigInt(value) }), type })

/**
 * A floating-point literal, a `Float64` unless `type` says otherwise.
 *
 * @since 0.0.0
 * @category constructors
 */
export const float = (value: number, type: Type.Float32 | Type.Float64 = Type.float64): Literal =>
  Literal.make({ value: new CoreLiteral.FloatLiteral({ value }), type })

/**
 * @since 0.0.0
 * @category constructors
 */
export const bool = (value: boolean): Literal =>
  Literal.make({ value: new CoreLiteral.BooleanLiteral({ value }), type: Type.bool })

/**
 * @since 0.0.0
 * @category constructors
 */
export const string = (value: string): Literal =>
  Literal.make({ value: new CoreLiteral.StringLiteral({ value }), type: Type.string })

/**
 * @since 0.0.0
 * @category constructors
 */
export const lambda = (parameters: ReadonlyArray<Variable>, body: Expr): Lambda => Lambda.make({ parameters, body })

/**
 * @since 0.0.0
 * @category constructors
 */
export const call = (callee: Expr, args: ReadonlyArray<Expr>): Call => Call.make({ callee, args })

/**
 * @since 0.0.0
 * @category constructors
 */
export const index = (sequence: Expr, at: Expr): Index => Index.make({ sequence, index: at })

/**
 * @since 0.0.0
 * @category constructors
 */
export const negate = (operand: Expr): Unary => Unary.make({ operator: "-", operand })

/**
 * @since 0.0.0
 * @category constructors
 */
export const not = (operand: Expr): Unary => Unary.make({ operator: "!", operand })

/**
 * Any binary operation.
 *
 * @since 0.0.0
 * @category constructors
 */
export const binary = (left: Expr, operator: BinaryOperator, right: Expr): Binary =>
  Binary.make({ operator, left, right })

/**
 * @since 0.0.0
 * @category constructors
 */
export const add = (left: Expr, right: Expr): Binary => binary(left, "+", right)

/**
 * @since 0.0.0
 * @category constructors
 */
export const sub = (left: Expr, right: Expr): Binary => binary(left, "-", right)

/**
 * @since 0.0.0
 * @category constructors
 */
export const mul = (left: Expr, right: Expr): Binary => binary(left, "*", right)

/**
 * @since 0.0.0
 * @category constructors
 */
export const and = (left: Expr, right: Expr): Binary => binary(left, "&&", right)

/**
 * @since 0.0.0
 * @category constructors
 */
export const or = (left: Expr, right: Expr): Binary => binary(left, "||", right)

/**
 * @since 0.0.0
 * @category constructors
 */
export const conditional = (condition: Expr, whenTrue: Expr, whenFalse: Expr): Conditional =>
  Conditional.make({ condition, whenTrue, whenFalse })

/**
 * @since 0.0.0
 * @category constructors
 */
export const zero = (type: Type.Type): Zero => Zero.make({ type })

/**
 * @since 0.0.0
 * @category constructors
 */
export const map = (source: Expr, fn: Lambda): Map => Map.make({ source, fn })

/**
 * @since 0.0.0
 * @category constructors
 */
export const filter = (source: Expr, predicate: Lambda): Filter => Filter.make({ source, predicate })

/**
 * @since 0.0.0
 * @category constructors
 */
export const fold = (source: Expr, initial: Expr, fn: Lambda): Fold => Fold.make({ source, initial, fn })

/**
 * @since 0.0.0
 * @category constructors
 */
export const iterate = (source: Expr, fn: Lambda): Iterate => Iterate.make({ source, fn })

/**
 * A `Let` statement.
 *
 * @since 0.0.0
 * @category constructors
 */
export const define = (target: Variable, value: Expr): Let => Let.make({ variable: target, value })

/**
 * A `Var` statement.
 *
 * @since 0.0.0
 * @category constructors
 */
export const declare = (target: Variable, value?: Expr): Var =>
  value === undefined ? Var.make({ variable: target }) : Var.make({ variable: target, value })

/**
 * An `If` statement.
 *
 * @since 0.0.0
 * @category constructors
 */
export const when = (condition: Expr, whenTrue: ReadonlyArray<Stmt>, whenFalse: ReadonlyArray<Stmt> = []): If =>
  If.make({ condition, whenTrue, whenFalse })

/**
 * @since 0.0.0
 * @category constructors
 */
export const assign = (target: Variable | Index, value: Expr): Assign => Assign.make({ target, value })

/**
 * @since 0.0.0
 * @category constructors
 */
export const forEach = (target: Variable, source: Expr, body: ReadonlyArray<Stmt>): ForEach =>
  ForEach.make({ variable: target, source, body })

/**
 * @since 0.0.0
 * @category constructors
 */
export const forRange = (target: Variable, count: number, body: ReadonlyArray<Stmt>): ForRange =>
  ForRange.make({ variable: target, count, body })

/**
 * @since 0.0.0
 * @category constructors
 */
export const append = (list: Variable, value: Expr): Append => Append.make({ list, value })

/**
 * @since 0.0.0
 * @category constructors
 */
export const expression = (expr: Expr): Expression => Expression.make({ expression: expr })
