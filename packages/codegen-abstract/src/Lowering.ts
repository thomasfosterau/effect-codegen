/**
 * The shared driver that lowers an abstract tree with a language's
 * {@link Lowerer.Lowerer}: it names variables, hoists the statements loop
 * fallbacks need while keeping evaluation order, and collects every
 * construct the target can't express.
 *
 * @since 0.0.0
 */
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import type * as Ast from "./Ast.ts"
import { Driver } from "./internal/driver.ts"
import type * as Lowerer from "./Lowerer.ts"

/**
 * A free variable with no binding: the generator didn't say what it stands
 * for in the target.
 *
 * @since 0.0.0
 * @category errors
 */
export class UnboundVariable extends Schema.TaggedError<UnboundVariable, { readonly UnboundVariable: unique symbol }>()(
  "UnboundVariable",
  {
    hint: Schema.String
  }
) {
  override get message(): string {
    return `the free variable "${this.hint}" has no binding`
  }
}

/**
 * Every reason a tree couldn't be lowered, so a generator moving to a new
 * target sees all its gaps at once.
 *
 * @since 0.0.0
 * @category errors
 */
export class LoweringError extends Schema.TaggedError<LoweringError, { readonly LoweringError: unique symbol }>()(
  "LoweringError",
  {
    failures: Schema.NonEmptyArray(Schema.Union([Capability.Unsupported, UnboundVariable]))
  }
) {
  override get message(): string {
    return Array.map(this.failures, (failure) => failure.message).join("; ")
  }
}

/**
 * What a tree's free variables stand for in the target, and the names
 * already in scope where its output goes, which lowering won't reuse.
 *
 * @since 0.0.0
 * @category models
 */
export interface Options<Expr> {
  readonly bindings?: ReadonlyArray<readonly [Ast.Variable, Expr]>
  readonly reserved?: Iterable<string>
}

const run = <Stmt, Expr, Type, A>(
  lowerer: Lowerer.Lowerer<Stmt, Expr, Type>,
  options: Options<Expr>,
  transform: (driver: Driver<Stmt, Expr, Type, UnboundVariable>) => A
): Effect.Effect<A, LoweringError, Capability.Capabilities> =>
  Effect.gen(function* () {
    const capabilities = yield* Capability.Capabilities
    const driver = new Driver(
      lowerer,
      capabilities,
      options?.bindings ?? [],
      options?.reserved ?? [],
      (hint) => new UnboundVariable({ hint })
    )
    const result = transform(driver)
    return yield* Array.match(driver.failures, {
      onEmpty: () => Effect.succeed(result),
      onNonEmpty: (failures) => Effect.fail(new LoweringError({ failures }))
    })
  })

/**
 * Lowers an expression into statements to place before the use site and the
 * value to use there.
 *
 * @example
 * ```ts
 * import * as Ast from "@thomasfosterau/effect-codegen-abstract/Ast"
 * import type * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
 * import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
 * import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
 *
 * declare const lowerer: Lowerer.Lowerer<unknown, string, unknown>
 * const xs = Ast.variable("xs", Type.list(Type.int32))
 * const x = Ast.variable("x", Type.int32)
 * Lowering.lower(lowerer, Ast.map(xs, Ast.lambda([x], Ast.add(x, Ast.int(1)))), {
 *   bindings: [[xs, "values"]]
 * })
 * ```
 *
 * @since 0.0.0
 * @category lowering
 */
export const lower = <Stmt, Expr, Type>(
  lowerer: Lowerer.Lowerer<Stmt, Expr, Type>,
  expr: Ast.Expr,
  options: Options<Expr> = {}
): Effect.Effect<Lowerer.Lowered<Stmt, Expr>, LoweringError, Capability.Capabilities> =>
  run(lowerer, options, (driver) => {
    const statements: Array<Stmt> = []
    const value = driver.expr(expr, statements)
    return { statements, value }
  })

/**
 * Lowers statements, in order.
 *
 * @since 0.0.0
 * @category lowering
 */
export const lowerStatements = <Stmt, Expr, Type>(
  lowerer: Lowerer.Lowerer<Stmt, Expr, Type>,
  statements: ReadonlyArray<Ast.Stmt>,
  options: Options<Expr> = {}
): Effect.Effect<ReadonlyArray<Stmt>, LoweringError, Capability.Capabilities> =>
  run(lowerer, options, (driver) => driver.block(statements))
