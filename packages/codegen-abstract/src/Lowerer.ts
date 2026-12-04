/**
 * The interface a language implements to lower abstract trees into its own
 * AST: one handler per primitive, which must lower it, and one per
 * operation, which may decline so the shared loop desugaring is used
 * instead.
 *
 * @since 0.0.0
 */
import type * as Capability from "@thomasfosterau/effect-codegen/Capability"
import type * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import type * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Option from "effect/Option"
import type * as Result from "effect/Result"
import type * as Ast from "./Ast.ts"
import type * as Type from "./Type.ts"

/**
 * A lowered expression: `statements` to run before the use site, in order,
 * and the `value` to use there.
 *
 * @since 0.0.0
 * @category models
 */
export interface Lowered<Stmt, Expr> {
  readonly statements: ReadonlyArray<Stmt>
  readonly value: Expr
}

/**
 * A variable as a handler sees it: its final `name`, its abstract `type` and
 * that type lowered.
 *
 * @since 0.0.0
 * @category models
 */
export interface Binder<Ty> {
  readonly name: Identifier.Identifier
  readonly type: Type.Type
  readonly lowered: Ty
}

/**
 * A lambda lowered for a handler to place: its parameters, and its body with
 * the statements that must run inside it.
 *
 * @since 0.0.0
 * @category models
 */
export interface LoweredLambda<Stmt, Expr, Ty> {
  readonly parameters: ReadonlyArray<Binder<Ty>>
  readonly body: Lowered<Stmt, Expr>
  /** The body's type, lowered. */
  readonly result: Ty
}

/**
 * What an operation handler can do besides building its result.
 *
 * @since 0.0.0
 * @category models
 */
export interface OperationContext<Stmt, Expr, Ty> {
  readonly capabilities: Capability.CapabilitySet
  /**
   * Lowers an operand. Statements it needs are hoisted before the
   * operation, and dropped if the handler declines.
   */
  readonly lower: (expr: Ast.Expr) => Expr
  /**
   * Lowers operands that are evaluated in order, binding an earlier one with
   * effects to a temporary when a later one hoists statements.
   */
  readonly lowerAll: (exprs: ReadonlyArray<Ast.Expr>) => ReadonlyArray<Expr>
  /** Names a lambda's parameters and lowers its body. */
  readonly lambda: (fn: Ast.Lambda) => LoweredLambda<Stmt, Expr, Ty>
  readonly type: (type: Type.Type) => Ty
}

/**
 * The value of an operation lowered idiomatically: an expression, or for
 * {@link Ast.Iterate}, statements.
 *
 * @since 0.0.0
 * @category models
 */
export type OperationResult<Tag extends Ast.Operation["_tag"], Stmt, Expr> = Tag extends "Iterate"
  ? ReadonlyArray<Stmt>
  : Expr

/**
 * One handler per operation. `Option.none()` declines, so the driver lowers
 * the operation's loop desugaring instead.
 *
 * @since 0.0.0
 * @category models
 */
export type Operations<Stmt, Expr, Ty> = {
  readonly [Tag in Ast.Operation["_tag"]]: (
    node: Extract<Ast.Operation, { readonly _tag: Tag }>,
    context: OperationContext<Stmt, Expr, Ty>
  ) => Option.Option<OperationResult<Tag, Stmt, Expr>>
}

/**
 * How one language lowers abstract trees. Primitive handlers are total: the
 * driver reports a construct the target's capabilities lack before calling
 * them, and discards the output when it does.
 *
 * @since 0.0.0
 * @category models
 */
export interface Lowerer<Stmt, Expr, Ty> {
  /** The language named in `Unsupported` errors. */
  readonly language: string
  /** The language's identifier rules, for names lowering makes. */
  readonly identifier: (name: string) => Result.Result<Identifier.Identifier, Identifier.InvalidIdentifier>
  /** Lowers a type, with `lower` for its component types. */
  readonly type: (type: Type.Type, lower: (type: Type.Type) => Ty) => Ty

  readonly variable: (name: Identifier.Identifier) => Expr
  readonly literal: (literal: Literal.Literal, type: Type.Type) => Expr
  /** The type's default value, with `zero` for component types. */
  readonly zero: (type: Type.Type, zero: (type: Type.Type) => Expr, lowerType: (type: Type.Type) => Ty) => Expr
  readonly lambda: (lambda: LoweredLambda<Stmt, Expr, Ty>) => Expr
  readonly call: (callee: Expr, args: ReadonlyArray<Expr>) => Expr
  /** Indexes with a `UInt32` or `Int32` value. */
  readonly index: (sequence: Expr, index: Expr) => Expr
  readonly unary: (operator: Ast.UnaryOperator, operand: Expr) => Expr
  /**
   * `operand` is the operands' type, for a language whose operators depend
   * on it, such as integer division where `/` alone divides floats.
   */
  readonly binary: (operator: Ast.BinaryOperator, left: Expr, right: Expr, operand: Type.Type) => Expr
  readonly conditional: (condition: Expr, whenTrue: Expr, whenFalse: Expr) => Expr

  readonly let: (binder: Binder<Ty>, value: Expr) => Stmt
  readonly var: (binder: Binder<Ty>, value: Option.Option<Expr>) => Stmt
  readonly assign: (target: Expr, value: Expr) => Stmt
  readonly forEach: (binder: Binder<Ty>, source: Expr, body: ReadonlyArray<Stmt>) => Stmt
  /** Counts `binder`, a `UInt32`, from 0 up to `count` exclusive. */
  readonly forRange: (binder: Binder<Ty>, count: number, body: ReadonlyArray<Stmt>) => Stmt
  readonly if: (condition: Expr, whenTrue: ReadonlyArray<Stmt>, whenFalse: ReadonlyArray<Stmt>) => Stmt
  readonly append: (list: Expr, value: Expr) => Stmt
  readonly expression: (expr: Expr) => Stmt

  readonly operations: Operations<Stmt, Expr, Ty>
}

/**
 * `lowerer` with every operation handler declining, so each operation lowers
 * through its loop desugaring. For testing the fallback a target never
 * otherwise takes.
 *
 * @since 0.0.0
 * @category combinators
 */
export const declining = <Stmt, Expr, Ty>(lowerer: Lowerer<Stmt, Expr, Ty>): Lowerer<Stmt, Expr, Ty> => ({
  ...lowerer,
  operations: {
    Map: () => Option.none(),
    Filter: () => Option.none(),
    Fold: () => Option.none(),
    Iterate: () => Option.none()
  }
})
