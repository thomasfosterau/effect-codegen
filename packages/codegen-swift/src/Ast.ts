/**
 * Swift syntax nodes, named after their SwiftSyntax counterparts without the
 * `Syntax` suffix (`StringLiteralExprSyntax` is `StringLiteralExpr`). All
 * nodes live in this one module because expressions, statements and
 * declarations refer to one another.
 *
 * @since 0.0.0
 */
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Arr from "effect/Array"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"
import { SwiftIdentifier } from "./Identifier.ts"

// Expressions -----------------------------------------------------------------

/**
 * A reference to a declaration by name: a variable, function or type used as
 * a value.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DeclReferenceExpr extends Schema.TaggedClass<
  DeclReferenceExpr,
  { readonly DeclReferenceExpr: unique symbol }
>()("DeclReferenceExpr", {
  baseName: SwiftIdentifier
}) {}

/**
 * How an integer literal is written. Decimal when absent.
 *
 * @since 0.0.0
 * @category expressions
 */
export const Radix = Schema.Literals(["binary", "octal", "decimal", "hexadecimal"])

/**
 * @since 0.0.0
 * @category expressions
 */
export type Radix = typeof Radix.Type

/**
 * An integer literal such as `42`, `0xFF` or `0b1010`. A negative value
 * prints with a leading `-`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IntegerLiteralExpr extends Schema.TaggedClass<
  IntegerLiteralExpr,
  { readonly IntegerLiteralExpr: unique symbol }
>()("IntegerLiteralExpr", {
  value: Literal.IntegerLiteral,
  radix: Schema.optionalKey(Radix)
}) {}

/**
 * A floating-point literal such as `1.5` or `1e-7`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class FloatLiteralExpr extends Schema.TaggedClass<
  FloatLiteralExpr,
  { readonly FloatLiteralExpr: unique symbol }
>()("FloatLiteralExpr", {
  value: Literal.FloatLiteral
}) {}

/**
 * `true` or `false`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class BooleanLiteralExpr extends Schema.TaggedClass<
  BooleanLiteralExpr,
  { readonly BooleanLiteralExpr: unique symbol }
>()("BooleanLiteralExpr", {
  value: Literal.BooleanLiteral
}) {}

/**
 * `nil`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class NilLiteralExpr extends Schema.TaggedClass<NilLiteralExpr, { readonly NilLiteralExpr: unique symbol }>()(
  "NilLiteralExpr",
  {}
) {}

/**
 * Literal text inside a string literal. The printer escapes it for the
 * literal's form.
 *
 * @since 0.0.0
 * @category expressions
 */
export class StringSegment extends Schema.TaggedClass<StringSegment, { readonly StringSegment: unique symbol }>()(
  "StringSegment",
  {
    content: Literal.StringLiteral
  }
) {}

/**
 * An expression with an optional argument label, as in call arguments and
 * string interpolations (`\(price, format: .currency)`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class LabeledExpr extends Schema.TaggedClass<LabeledExpr, { readonly LabeledExpr: unique symbol }>()(
  "LabeledExpr",
  {
    label: Schema.optionalKey(SwiftIdentifier),
    expression: Schema.suspend((): Schema.Schema<Expr> => Expr)
  }
) {}

/**
 * An interpolation inside a string literal: `\(name)`, or with labels for a
 * custom `appendInterpolation`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExpressionSegment extends Schema.TaggedClass<
  ExpressionSegment,
  { readonly ExpressionSegment: unique symbol }
>()("ExpressionSegment", {
  expressions: Schema.NonEmptyArray(LabeledExpr)
}) {}

/**
 * @since 0.0.0
 * @category expressions
 */
export const StringLiteralSegment = Schema.Union([StringSegment, ExpressionSegment])

/**
 * @since 0.0.0
 * @category expressions
 */
export type StringLiteralSegment = typeof StringLiteralSegment.Type

/**
 * A string literal. `multiline` prints it between `"""` lines; `raw` prints
 * it between `#` delimiters, with as many as its content needs, so
 * backslashes and quotes need no escaping. A single-line literal whose
 * interpolation can't fit on one line prints as a multi-line one.
 *
 * @since 0.0.0
 * @category expressions
 */
export class StringLiteralExpr extends Schema.TaggedClass<
  StringLiteralExpr,
  { readonly StringLiteralExpr: unique symbol }
>()("StringLiteralExpr", {
  segments: Schema.Array(StringLiteralSegment),
  multiline: Schema.optionalKey(Schema.Boolean),
  raw: Schema.optionalKey(Schema.Boolean)
}) {}

/**
 * Any Swift expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export type Expr =
  | DeclReferenceExpr
  | IntegerLiteralExpr
  | FloatLiteralExpr
  | BooleanLiteralExpr
  | NilLiteralExpr
  | StringLiteralExpr

/**
 * @since 0.0.0
 * @category expressions
 */
export const Expr: Schema.Schema<Expr> = Schema.Union([
  DeclReferenceExpr,
  IntegerLiteralExpr,
  FloatLiteralExpr,
  BooleanLiteralExpr,
  NilLiteralExpr,
  StringLiteralExpr
])

// Constructors ------------------------------------------------------------------

/**
 * A reference to `name`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const reference = (name: CoreIdentifier.Identifier): DeclReferenceExpr =>
  new DeclReferenceExpr({ baseName: name })

/**
 * An integer literal.
 *
 * @since 0.0.0
 * @category constructors
 */
export const integer = (value: bigint, radix: Radix = "decimal"): IntegerLiteralExpr =>
  new IntegerLiteralExpr({ value: new Literal.IntegerLiteral({ value }), radix })

/**
 * A floating-point literal.
 *
 * @since 0.0.0
 * @category constructors
 */
export const float = (value: number): FloatLiteralExpr =>
  new FloatLiteralExpr({ value: new Literal.FloatLiteral({ value }) })

/**
 * `true` or `false`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const boolean = (value: boolean): BooleanLiteralExpr =>
  new BooleanLiteralExpr({ value: new Literal.BooleanLiteral({ value }) })

/**
 * `nil`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const nil: NilLiteralExpr = new NilLiteralExpr({})

/**
 * A string literal from text and interpolated expressions, in order.
 *
 * @example
 * ```ts
 * import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
 *
 * // "Hello, \(name)!"
 * declare const name: Ast.Expr
 * Ast.string(["Hello, ", name, "!"])
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const string = (
  parts: ReadonlyArray<string | Expr | ExpressionSegment>,
  options?: { readonly multiline?: boolean; readonly raw?: boolean }
): StringLiteralExpr =>
  new StringLiteralExpr({
    segments: Arr.map(parts, (part) =>
      P.isString(part)
        ? new StringSegment({ content: new Literal.StringLiteral({ value: part }) })
        : part instanceof ExpressionSegment
          ? part
          : new ExpressionSegment({ expressions: [new LabeledExpr({ expression: part })] })
    ),
    ...options
  })
