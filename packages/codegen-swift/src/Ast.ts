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

// Types -----------------------------------------------------------------------

const TypeRef = Schema.suspend((): Schema.Schema<Type> => Type)

/**
 * `Any` and `Self` are keywords, so a type naming them uses the keyword
 * rather than an identifier (which would print in backticks).
 *
 * @since 0.0.0
 * @category types
 */
export const TypeKeyword = Schema.Literals(["Any", "Self"])

/**
 * @since 0.0.0
 * @category types
 */
export type TypeKeyword = typeof TypeKeyword.Type

/**
 * A type by name, with generic arguments: `Int`, `Array<Element>`, `Self`.
 *
 * @since 0.0.0
 * @category types
 */
export class IdentifierType extends Schema.TaggedClass<IdentifierType, { readonly IdentifierType: unique symbol }>()(
  "IdentifierType",
  {
    name: Schema.Union([SwiftIdentifier, TypeKeyword]),
    genericArguments: Schema.optionalKey(Schema.NonEmptyArray(TypeRef))
  }
) {}

/**
 * A type nested in another: `Swift.Array<Int>`, `Self.Element`. A member
 * named `Type` or `Protocol` prints in backticks, so it isn't read as a
 * metatype.
 *
 * @since 0.0.0
 * @category types
 */
export class MemberType extends Schema.TaggedClass<MemberType, { readonly MemberType: unique symbol }>()("MemberType", {
  baseType: Schema.suspend((): Schema.Schema<TypeIdentifier> => TypeIdentifier),
  name: SwiftIdentifier,
  genericArguments: Schema.optionalKey(Schema.NonEmptyArray(TypeRef))
}) {}

/**
 * A named type, the only kind that can be a member type's base or part of a
 * composition.
 *
 * @since 0.0.0
 * @category types
 */
export const TypeIdentifier: Schema.Schema<IdentifierType | MemberType> = Schema.Union([IdentifierType, MemberType])

/**
 * @since 0.0.0
 * @category types
 */
export type TypeIdentifier = typeof TypeIdentifier.Type

/**
 * `Wrapped?`.
 *
 * @since 0.0.0
 * @category types
 */
export class OptionalType extends Schema.TaggedClass<OptionalType, { readonly OptionalType: unique symbol }>()(
  "OptionalType",
  {
    wrappedType: TypeRef
  }
) {}

/**
 * `Wrapped!`.
 *
 * @since 0.0.0
 * @category types
 */
export class ImplicitlyUnwrappedOptionalType extends Schema.TaggedClass<
  ImplicitlyUnwrappedOptionalType,
  { readonly ImplicitlyUnwrappedOptionalType: unique symbol }
>()("ImplicitlyUnwrappedOptionalType", {
  wrappedType: TypeRef
}) {}

/**
 * `[Element]`.
 *
 * @since 0.0.0
 * @category types
 */
export class ArrayType extends Schema.TaggedClass<ArrayType, { readonly ArrayType: unique symbol }>()("ArrayType", {
  element: TypeRef
}) {}

/**
 * `[Key: Value]`.
 *
 * @since 0.0.0
 * @category types
 */
export class DictionaryType extends Schema.TaggedClass<DictionaryType, { readonly DictionaryType: unique symbol }>()(
  "DictionaryType",
  {
    key: TypeRef,
    value: TypeRef
  }
) {}

/**
 * One element of a tuple type or a function type's parameter list:
 * `label: Type`. In a function type only `_` and a second name are allowed
 * (`(_ count: Int) -> Void`); `ellipsis` makes it variadic (`Int...`).
 *
 * @since 0.0.0
 * @category types
 */
export class TupleTypeElement extends Schema.TaggedClass<
  TupleTypeElement,
  { readonly TupleTypeElement: unique symbol }
>()("TupleTypeElement", {
  firstName: Schema.optionalKey(Schema.Union([SwiftIdentifier, Schema.Literal("_")])),
  secondName: Schema.optionalKey(SwiftIdentifier),
  type: TypeRef,
  ellipsis: Schema.optionalKey(Schema.Boolean)
}) {}

/**
 * `(Int, String)`, `(x: Int, y: Int)` or `()`. A single unlabelled element
 * is a parenthesised type.
 *
 * @since 0.0.0
 * @category types
 */
export class TupleType extends Schema.TaggedClass<TupleType, { readonly TupleType: unique symbol }>()("TupleType", {
  elements: Schema.Array(TupleTypeElement)
}) {}

/**
 * The effects of a function type or declaration: `async`, and `throws` with
 * an optional thrown error type (`throws(ParseError)`).
 *
 * @since 0.0.0
 * @category types
 */
export class EffectSpecifiers extends Schema.TaggedClass<
  EffectSpecifiers,
  { readonly EffectSpecifiers: unique symbol }
>()("EffectSpecifiers", {
  async: Schema.optionalKey(Schema.Boolean),
  throws: Schema.optionalKey(Schema.Union([Schema.Boolean, TypeRef]))
}) {}

/**
 * `(Parameters) async throws -> Return`.
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionType extends Schema.TaggedClass<FunctionType, { readonly FunctionType: unique symbol }>()(
  "FunctionType",
  {
    parameters: Schema.Array(TupleTypeElement),
    effectSpecifiers: Schema.optionalKey(EffectSpecifiers),
    returnType: TypeRef
  }
) {}

/**
 * `A & B`.
 *
 * @since 0.0.0
 * @category types
 */
export class CompositionType extends Schema.TaggedClass<CompositionType, { readonly CompositionType: unique symbol }>()(
  "CompositionType",
  {
    elements: Schema.Array(TypeIdentifier).check(Schema.isMinLength(2))
  }
) {}

/**
 * The constraint of an opaque or existential type.
 *
 * @since 0.0.0
 * @category types
 */
export const Constraint: Schema.Schema<IdentifierType | MemberType | CompositionType | MetatypeType> = Schema.suspend(
  () => Schema.Union([IdentifierType, MemberType, CompositionType, MetatypeType])
)

/**
 * @since 0.0.0
 * @category types
 */
export type Constraint = typeof Constraint.Type

/**
 * `some View` or `any Error`.
 *
 * @since 0.0.0
 * @category types
 */
export class SomeOrAnyType extends Schema.TaggedClass<SomeOrAnyType, { readonly SomeOrAnyType: unique symbol }>()(
  "SomeOrAnyType",
  {
    specifier: Schema.Literals(["some", "any"]),
    constraint: Constraint
  }
) {}

/**
 * `Base.Type` or `Base.Protocol`.
 *
 * @since 0.0.0
 * @category types
 */
export class MetatypeType extends Schema.TaggedClass<MetatypeType, { readonly MetatypeType: unique symbol }>()(
  "MetatypeType",
  {
    baseType: TypeRef,
    metatypeSpecifier: Schema.Literals(["Type", "Protocol"])
  }
) {}

/**
 * An attribute: `@escaping`, `@MainActor`, `@Environment(\.dismiss)`.
 * Declarations use it too.
 *
 * @since 0.0.0
 * @category types
 */
export class Attribute extends Schema.TaggedClass<Attribute, { readonly Attribute: unique symbol }>()("Attribute", {
  attributeName: TypeIdentifier,
  arguments: Schema.optionalKey(Schema.Array(LabeledExpr))
}) {}

/**
 * A type with specifiers and attributes before it: `inout Int`,
 * `@escaping @Sendable () -> Void`.
 *
 * @since 0.0.0
 * @category types
 */
export class AttributedType extends Schema.TaggedClass<AttributedType, { readonly AttributedType: unique symbol }>()(
  "AttributedType",
  {
    specifiers: Schema.optionalKey(Schema.Array(Schema.Literals(["inout", "borrowing", "consuming", "sending"]))),
    attributes: Schema.optionalKey(Schema.Array(Attribute)),
    baseType: TypeRef
  }
) {}

/**
 * `repeat Pattern`, expanding a parameter pack.
 *
 * @since 0.0.0
 * @category types
 */
export class PackExpansionType extends Schema.TaggedClass<
  PackExpansionType,
  { readonly PackExpansionType: unique symbol }
>()("PackExpansionType", {
  repetitionPattern: TypeRef
}) {}

/**
 * `each T`, one element of a parameter pack.
 *
 * @since 0.0.0
 * @category types
 */
export class PackElementType extends Schema.TaggedClass<PackElementType, { readonly PackElementType: unique symbol }>()(
  "PackElementType",
  {
    pack: TypeRef
  }
) {}

/**
 * Any Swift type.
 *
 * @since 0.0.0
 * @category types
 */
export type Type =
  | IdentifierType
  | MemberType
  | OptionalType
  | ImplicitlyUnwrappedOptionalType
  | ArrayType
  | DictionaryType
  | TupleType
  | FunctionType
  | CompositionType
  | SomeOrAnyType
  | MetatypeType
  | AttributedType
  | PackExpansionType
  | PackElementType

/**
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  IdentifierType,
  MemberType,
  OptionalType,
  ImplicitlyUnwrappedOptionalType,
  ArrayType,
  DictionaryType,
  TupleType,
  FunctionType,
  CompositionType,
  SomeOrAnyType,
  MetatypeType,
  AttributedType,
  PackExpansionType,
  PackElementType
])

// Generics ----------------------------------------------------------------------

/**
 * A generic parameter: `T`, `T: Equatable`, or a pack `each T`.
 *
 * @since 0.0.0
 * @category generics
 */
export class GenericParameter extends Schema.TaggedClass<
  GenericParameter,
  { readonly GenericParameter: unique symbol }
>()("GenericParameter", {
  each: Schema.optionalKey(Schema.Boolean),
  name: SwiftIdentifier,
  inheritedType: Schema.optionalKey(TypeRef)
}) {}

/**
 * `<T, U: Hashable>`.
 *
 * @since 0.0.0
 * @category generics
 */
export class GenericParameterClause extends Schema.TaggedClass<
  GenericParameterClause,
  { readonly GenericParameterClause: unique symbol }
>()("GenericParameterClause", {
  parameters: Schema.NonEmptyArray(GenericParameter)
}) {}

/**
 * `T: Collection`, also used for layout constraints (`T: AnyObject`).
 *
 * @since 0.0.0
 * @category generics
 */
export class ConformanceRequirement extends Schema.TaggedClass<
  ConformanceRequirement,
  { readonly ConformanceRequirement: unique symbol }
>()("ConformanceRequirement", {
  leftType: TypeRef,
  rightType: TypeRef
}) {}

/**
 * `T.Element == Int`.
 *
 * @since 0.0.0
 * @category generics
 */
export class SameTypeRequirement extends Schema.TaggedClass<
  SameTypeRequirement,
  { readonly SameTypeRequirement: unique symbol }
>()("SameTypeRequirement", {
  leftType: TypeRef,
  rightType: TypeRef
}) {}

/**
 * @since 0.0.0
 * @category generics
 */
export const GenericRequirement = Schema.Union([ConformanceRequirement, SameTypeRequirement])

/**
 * @since 0.0.0
 * @category generics
 */
export type GenericRequirement = typeof GenericRequirement.Type

/**
 * `where T: Equatable, T.Element == Int`.
 *
 * @since 0.0.0
 * @category generics
 */
export class GenericWhereClause extends Schema.TaggedClass<
  GenericWhereClause,
  { readonly GenericWhereClause: unique symbol }
>()("GenericWhereClause", {
  requirements: Schema.NonEmptyArray(GenericRequirement)
}) {}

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

/**
 * A type by name, with optional generic arguments.
 *
 * @since 0.0.0
 * @category constructors
 */
export const typeNamed = (
  name: CoreIdentifier.Identifier | TypeKeyword,
  genericArguments?: Arr.NonEmptyReadonlyArray<Type>
): IdentifierType =>
  genericArguments === undefined ? new IdentifierType({ name }) : new IdentifierType({ name, genericArguments })
