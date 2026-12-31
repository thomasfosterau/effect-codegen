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
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import { SwiftIdentifier } from "./Identifier.ts"

// Expressions -----------------------------------------------------------------

const ExprRef = Schema.suspend((): Schema.Schema<Expr> => Expr)
const TypeRef = Schema.suspend((): Schema.Schema<Type> => Type)
const StmtRef = Schema.suspend((): Schema.Schema<Stmt> => Stmt)

/**
 * A closure's shorthand parameter: `$0`, `$1`, ….
 *
 * @since 0.0.0
 * @category expressions
 */
export const DollarIdentifier = Schema.String.check(
  Schema.makeFilter((text) => /^\$[0-9]+$/.test(text) || "a shorthand parameter is `$` and digits", {
    identifier: "DollarIdentifier",
    title: "shorthand parameter",
    description: "a closure shorthand parameter such as $0"
  })
)

/**
 * @since 0.0.0
 * @category expressions
 */
export type DollarIdentifier = typeof DollarIdentifier.Type

/**
 * What a reference or member access names: an identifier, a keyword that
 * names something (`self`, `Self`, `super`, `init`), or a shorthand
 * parameter.
 *
 * @since 0.0.0
 * @category expressions
 */
export const DeclName = Schema.Union([
  SwiftIdentifier,
  Schema.Literals(["self", "Self", "super", "init"]),
  DollarIdentifier
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type DeclName = typeof DeclName.Type

/**
 * A reference to a declaration by name: a variable, function or type used as
 * a value, or `self`, `super`, `$0`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DeclReferenceExpr extends Schema.TaggedClass<
  DeclReferenceExpr,
  { readonly DeclReferenceExpr: unique symbol }
>()("DeclReferenceExpr", {
  baseName: DeclName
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
    expression: ExprRef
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
 * `base.name`, or an implicit member `.name` when `base` is absent.
 *
 * @since 0.0.0
 * @category expressions
 */
export class MemberAccessExpr extends Schema.TaggedClass<
  MemberAccessExpr,
  { readonly MemberAccessExpr: unique symbol }
>()("MemberAccessExpr", {
  base: Schema.optionalKey(ExprRef),
  declName: DeclName
}) {}

/**
 * A trailing closure after the first, with its label:
 * `} onDismiss: { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class MultipleTrailingClosureElement extends Schema.TaggedClass<
  MultipleTrailingClosureElement,
  { readonly MultipleTrailingClosureElement: unique symbol }
>()("MultipleTrailingClosureElement", {
  label: SwiftIdentifier,
  closure: Schema.suspend((): Schema.Schema<ClosureExpr> => ClosureExpr)
}) {}

/**
 * `callee(arguments) { trailing closure } label: { … }`. With a trailing
 * closure and no arguments the parentheses are left out.
 *
 * @since 0.0.0
 * @category expressions
 */
export class FunctionCallExpr extends Schema.TaggedClass<
  FunctionCallExpr,
  { readonly FunctionCallExpr: unique symbol }
>()("FunctionCallExpr", {
  calledExpression: ExprRef,
  arguments: Schema.Array(LabeledExpr),
  trailingClosure: Schema.optionalKey(Schema.suspend((): Schema.Schema<ClosureExpr> => ClosureExpr)),
  additionalTrailingClosures: Schema.optionalKey(Schema.Array(MultipleTrailingClosureElement))
}) {}

/**
 * `base[arguments]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SubscriptCallExpr extends Schema.TaggedClass<
  SubscriptCallExpr,
  { readonly SubscriptCallExpr: unique symbol }
>()("SubscriptCallExpr", {
  calledExpression: ExprRef,
  arguments: Schema.NonEmptyArray(LabeledExpr)
}) {}

/**
 * `value!`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ForceUnwrapExpr extends Schema.TaggedClass<ForceUnwrapExpr, { readonly ForceUnwrapExpr: unique symbol }>()(
  "ForceUnwrapExpr",
  {
    expression: ExprRef
  }
) {}

/**
 * `value?`, the start of an optional chain such as `value?.count`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class OptionalChainingExpr extends Schema.TaggedClass<
  OptionalChainingExpr,
  { readonly OptionalChainingExpr: unique symbol }
>()("OptionalChainingExpr", {
  expression: ExprRef
}) {}

/**
 * The prefix operators: `-x`, `+x`, `!x`, `~x`.
 *
 * @since 0.0.0
 * @category expressions
 */
export const PrefixOperator = Schema.Literals(["-", "+", "!", "~"])

/**
 * @since 0.0.0
 * @category expressions
 */
export type PrefixOperator = typeof PrefixOperator.Type

/**
 * A prefix operator applied to an expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PrefixOperatorExpr extends Schema.TaggedClass<
  PrefixOperatorExpr,
  { readonly PrefixOperatorExpr: unique symbol }
>()("PrefixOperatorExpr", {
  operator: PrefixOperator,
  expression: ExprRef
}) {}

/**
 * `&value`, passing a variable to an `inout` parameter.
 *
 * @since 0.0.0
 * @category expressions
 */
export class InOutExpr extends Schema.TaggedClass<InOutExpr, { readonly InOutExpr: unique symbol }>()("InOutExpr", {
  expression: ExprRef
}) {}

/**
 * The standard library's infix operators, assignment included.
 *
 * @since 0.0.0
 * @category expressions
 */
export const InfixOperator = Schema.Literals([
  "<<",
  ">>",
  "&<<",
  "&>>",
  "*",
  "/",
  "%",
  "&",
  "&*",
  "+",
  "-",
  "|",
  "^",
  "&+",
  "&-",
  "...",
  "..<",
  "??",
  "<",
  "<=",
  ">",
  ">=",
  "==",
  "!=",
  "===",
  "!==",
  "~=",
  "&&",
  "||",
  "=",
  "*=",
  "/=",
  "%=",
  "+=",
  "-=",
  "<<=",
  ">>=",
  "&=",
  "|=",
  "^="
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type InfixOperator = typeof InfixOperator.Type

/**
 * `left op right`. The printer adds parentheses from Swift's precedence
 * groups, so the tree's shape is what the printed code means.
 *
 * @since 0.0.0
 * @category expressions
 */
export class InfixOperatorExpr extends Schema.TaggedClass<
  InfixOperatorExpr,
  { readonly InfixOperatorExpr: unique symbol }
>()("InfixOperatorExpr", {
  leftOperand: ExprRef,
  operator: InfixOperator,
  rightOperand: ExprRef
}) {}

/**
 * `condition ? then : else`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TernaryExpr extends Schema.TaggedClass<TernaryExpr, { readonly TernaryExpr: unique symbol }>()(
  "TernaryExpr",
  {
    condition: ExprRef,
    thenExpression: ExprRef,
    elseExpression: ExprRef
  }
) {}

/**
 * `value as Type`, `as?` or `as!`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class AsExpr extends Schema.TaggedClass<AsExpr, { readonly AsExpr: unique symbol }>()("AsExpr", {
  expression: ExprRef,
  questionOrExclamationMark: Schema.optionalKey(Schema.Literals(["?", "!"])),
  type: TypeRef
}) {}

/**
 * `value is Type`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IsExpr extends Schema.TaggedClass<IsExpr, { readonly IsExpr: unique symbol }>()("IsExpr", {
  expression: ExprRef,
  type: TypeRef
}) {}

/**
 * `try value`, `try?` or `try!`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TryExpr extends Schema.TaggedClass<TryExpr, { readonly TryExpr: unique symbol }>()("TryExpr", {
  questionOrExclamationMark: Schema.optionalKey(Schema.Literals(["?", "!"])),
  expression: ExprRef
}) {}

/**
 * `await value`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class AwaitExpr extends Schema.TaggedClass<AwaitExpr, { readonly AwaitExpr: unique symbol }>()("AwaitExpr", {
  expression: ExprRef
}) {}

/**
 * `[a, b, c]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ArrayExpr extends Schema.TaggedClass<ArrayExpr, { readonly ArrayExpr: unique symbol }>()("ArrayExpr", {
  elements: Schema.Array(ExprRef)
}) {}

/**
 * One `key: value` entry of a dictionary literal.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DictionaryElement extends Schema.TaggedClass<
  DictionaryElement,
  { readonly DictionaryElement: unique symbol }
>()("DictionaryElement", {
  key: ExprRef,
  value: ExprRef
}) {}

/**
 * `[key: value]`, or `[:]` when empty.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DictionaryExpr extends Schema.TaggedClass<DictionaryExpr, { readonly DictionaryExpr: unique symbol }>()(
  "DictionaryExpr",
  {
    elements: Schema.Array(DictionaryElement)
  }
) {}

/**
 * `(a, b: c)`, `()`, or a parenthesised expression when it has one
 * unlabelled element.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TupleExpr extends Schema.TaggedClass<TupleExpr, { readonly TupleExpr: unique symbol }>()("TupleExpr", {
  elements: Schema.Array(LabeledExpr)
}) {}

/**
 * `_`, the target of an assignment that discards its value.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DiscardAssignmentExpr extends Schema.TaggedClass<
  DiscardAssignmentExpr,
  { readonly DiscardAssignmentExpr: unique symbol }
>()("DiscardAssignmentExpr", {}) {}

/**
 * A property in a key path: `.name`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class KeyPathPropertyComponent extends Schema.TaggedClass<
  KeyPathPropertyComponent,
  { readonly KeyPathPropertyComponent: unique symbol }
>()("KeyPathPropertyComponent", {
  declName: DeclName
}) {}

/**
 * `?` or `!` in a key path.
 *
 * @since 0.0.0
 * @category expressions
 */
export class KeyPathOptionalComponent extends Schema.TaggedClass<
  KeyPathOptionalComponent,
  { readonly KeyPathOptionalComponent: unique symbol }
>()("KeyPathOptionalComponent", {
  questionOrExclamationMark: Schema.Literals(["?", "!"])
}) {}

/**
 * A subscript in a key path: `[0]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class KeyPathSubscriptComponent extends Schema.TaggedClass<
  KeyPathSubscriptComponent,
  { readonly KeyPathSubscriptComponent: unique symbol }
>()("KeyPathSubscriptComponent", {
  arguments: Schema.NonEmptyArray(LabeledExpr)
}) {}

/**
 * @since 0.0.0
 * @category expressions
 */
export const KeyPathComponent = Schema.Union([
  KeyPathPropertyComponent,
  KeyPathOptionalComponent,
  KeyPathSubscriptComponent
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type KeyPathComponent = typeof KeyPathComponent.Type

/**
 * `\Root.path` or `\.path`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class KeyPathExpr extends Schema.TaggedClass<KeyPathExpr, { readonly KeyPathExpr: unique symbol }>()(
  "KeyPathExpr",
  {
    root: Schema.optionalKey(TypeRef),
    components: Schema.NonEmptyArray(KeyPathComponent)
  }
) {}

/**
 * A closure parameter with an optional type: `x`, `_ x: Int`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ClosureParameter extends Schema.TaggedClass<
  ClosureParameter,
  { readonly ClosureParameter: unique symbol }
>()("ClosureParameter", {
  firstName: Schema.Union([SwiftIdentifier, Schema.Literal("_")]),
  secondName: Schema.optionalKey(SwiftIdentifier),
  type: Schema.optionalKey(TypeRef)
}) {}

/**
 * One capture in a closure's capture list: `weak self`, `x = y`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ClosureCapture extends Schema.TaggedClass<ClosureCapture, { readonly ClosureCapture: unique symbol }>()(
  "ClosureCapture",
  {
    specifier: Schema.optionalKey(Schema.Literals(["weak", "unowned"])),
    name: DeclName,
    initializer: Schema.optionalKey(ExprRef)
  }
) {}

/**
 * What comes before `in`: `[weak self] (x: Int) async throws -> Int`.
 * `parameters` print in parentheses when `parenthesized` is set or any has a
 * type, and as bare names (`x, y in`) otherwise.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ClosureSignature extends Schema.TaggedClass<
  ClosureSignature,
  { readonly ClosureSignature: unique symbol }
>()("ClosureSignature", {
  attributes: Schema.optionalKey(Schema.Array(Schema.suspend((): Schema.Schema<Attribute> => Attribute))),
  capture: Schema.optionalKey(Schema.Array(ClosureCapture)),
  parameters: Schema.optionalKey(Schema.Array(ClosureParameter)),
  parenthesized: Schema.optionalKey(Schema.Boolean),
  effectSpecifiers: Schema.optionalKey(Schema.suspend((): Schema.Schema<EffectSpecifiers> => EffectSpecifiers)),
  returnType: Schema.optionalKey(TypeRef)
}) {}

/**
 * `{ signature in statements }`. Result-builder bodies, such as a SwiftUI
 * view's, are closures whose statements are the built values.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ClosureExpr extends Schema.TaggedClass<ClosureExpr, { readonly ClosureExpr: unique symbol }>()(
  "ClosureExpr",
  {
    signature: Schema.optionalKey(ClosureSignature),
    statements: Schema.Array(StmtRef)
  }
) {}

/**
 * `if conditions { … } else …`, a statement or (since Swift 5.9) an
 * expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IfExpr extends Schema.TaggedClass<IfExpr, { readonly IfExpr: unique symbol }>()("IfExpr", {
  conditions: Schema.NonEmptyArray(Schema.suspend((): Schema.Schema<ConditionElement> => ConditionElement)),
  body: Schema.Array(StmtRef),
  elseBody: Schema.optionalKey(
    Schema.Union([
      Schema.suspend((): Schema.Schema<IfExpr> => IfExpr),
      Schema.Struct({ statements: Schema.Array(StmtRef) })
    ])
  )
}) {}

/**
 * `switch subject { cases }`, a statement or an expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SwitchExpr extends Schema.TaggedClass<SwitchExpr, { readonly SwitchExpr: unique symbol }>()("SwitchExpr", {
  subject: ExprRef,
  cases: Schema.Array(Schema.suspend((): Schema.Schema<SwitchCase> => SwitchCase))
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
  | MemberAccessExpr
  | FunctionCallExpr
  | SubscriptCallExpr
  | ForceUnwrapExpr
  | OptionalChainingExpr
  | PrefixOperatorExpr
  | InOutExpr
  | InfixOperatorExpr
  | TernaryExpr
  | AsExpr
  | IsExpr
  | TryExpr
  | AwaitExpr
  | ArrayExpr
  | DictionaryExpr
  | TupleExpr
  | DiscardAssignmentExpr
  | KeyPathExpr
  | ClosureExpr
  | IfExpr
  | SwitchExpr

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
  StringLiteralExpr,
  MemberAccessExpr,
  FunctionCallExpr,
  SubscriptCallExpr,
  ForceUnwrapExpr,
  OptionalChainingExpr,
  PrefixOperatorExpr,
  InOutExpr,
  InfixOperatorExpr,
  TernaryExpr,
  AsExpr,
  IsExpr,
  TryExpr,
  AwaitExpr,
  ArrayExpr,
  DictionaryExpr,
  TupleExpr,
  DiscardAssignmentExpr,
  KeyPathExpr,
  ClosureExpr,
  IfExpr,
  SwitchExpr
])

// Types -----------------------------------------------------------------------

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

// Patterns ----------------------------------------------------------------------

const PatternRef = Schema.suspend((): Schema.Schema<Pattern> => Pattern)

/**
 * A name a pattern binds: `x` in `let x`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class IdentifierPattern extends Schema.TaggedClass<
  IdentifierPattern,
  { readonly IdentifierPattern: unique symbol }
>()("IdentifierPattern", {
  identifier: SwiftIdentifier
}) {}

/**
 * `_`, matching anything.
 *
 * @since 0.0.0
 * @category patterns
 */
export class WildcardPattern extends Schema.TaggedClass<WildcardPattern, { readonly WildcardPattern: unique symbol }>()(
  "WildcardPattern",
  {}
) {}

/**
 * One element of a tuple pattern, with an optional label.
 *
 * @since 0.0.0
 * @category patterns
 */
export class TuplePatternElement extends Schema.TaggedClass<
  TuplePatternElement,
  { readonly TuplePatternElement: unique symbol }
>()("TuplePatternElement", {
  label: Schema.optionalKey(SwiftIdentifier),
  pattern: PatternRef
}) {}

/**
 * `(a, b)`, or `(let x, _)` inside a binding.
 *
 * @since 0.0.0
 * @category patterns
 */
export class TuplePattern extends Schema.TaggedClass<TuplePattern, { readonly TuplePattern: unique symbol }>()(
  "TuplePattern",
  {
    elements: Schema.Array(TuplePatternElement)
  }
) {}

/**
 * `let pattern` or `var pattern`, binding the names inside.
 *
 * @since 0.0.0
 * @category patterns
 */
export class ValueBindingPattern extends Schema.TaggedClass<
  ValueBindingPattern,
  { readonly ValueBindingPattern: unique symbol }
>()("ValueBindingPattern", {
  bindingSpecifier: Schema.Literals(["let", "var"]),
  pattern: PatternRef
}) {}

/**
 * An enum case, optionally with a type and a pattern for its associated
 * values: `.some(let x)`, `Result.failure(_)`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class EnumCasePattern extends Schema.TaggedClass<EnumCasePattern, { readonly EnumCasePattern: unique symbol }>()(
  "EnumCasePattern",
  {
    type: Schema.optionalKey(TypeRef),
    caseName: SwiftIdentifier,
    associatedValues: Schema.optionalKey(TuplePattern)
  }
) {}

/**
 * `pattern?`, matching a non-nil optional.
 *
 * @since 0.0.0
 * @category patterns
 */
export class OptionalPattern extends Schema.TaggedClass<OptionalPattern, { readonly OptionalPattern: unique symbol }>()(
  "OptionalPattern",
  {
    subPattern: PatternRef
  }
) {}

/**
 * `is Type`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class IsTypePattern extends Schema.TaggedClass<IsTypePattern, { readonly IsTypePattern: unique symbol }>()(
  "IsTypePattern",
  {
    type: TypeRef
  }
) {}

/**
 * `pattern as Type`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class AsTypePattern extends Schema.TaggedClass<AsTypePattern, { readonly AsTypePattern: unique symbol }>()(
  "AsTypePattern",
  {
    pattern: PatternRef,
    type: TypeRef
  }
) {}

/**
 * An expression matched with `~=`: `1...5`, `"yes"`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class ExpressionPattern extends Schema.TaggedClass<
  ExpressionPattern,
  { readonly ExpressionPattern: unique symbol }
>()("ExpressionPattern", {
  expression: ExprRef
}) {}

/**
 * Any pattern.
 *
 * @since 0.0.0
 * @category patterns
 */
export type Pattern =
  | IdentifierPattern
  | WildcardPattern
  | TuplePattern
  | ValueBindingPattern
  | EnumCasePattern
  | OptionalPattern
  | IsTypePattern
  | AsTypePattern
  | ExpressionPattern

/**
 * @since 0.0.0
 * @category patterns
 */
export const Pattern: Schema.Schema<Pattern> = Schema.Union([
  IdentifierPattern,
  WildcardPattern,
  TuplePattern,
  ValueBindingPattern,
  EnumCasePattern,
  OptionalPattern,
  IsTypePattern,
  AsTypePattern,
  ExpressionPattern
])

// Statements --------------------------------------------------------------------

/**
 * `let name = value` in a condition, or `let name` to unwrap a variable of
 * the same name.
 *
 * @since 0.0.0
 * @category statements
 */
export class OptionalBindingCondition extends Schema.TaggedClass<
  OptionalBindingCondition,
  { readonly OptionalBindingCondition: unique symbol }
>()("OptionalBindingCondition", {
  bindingSpecifier: Schema.Literals(["let", "var"]),
  pattern: PatternRef,
  type: Schema.optionalKey(TypeRef),
  initializer: Schema.optionalKey(ExprRef)
}) {}

/**
 * `case pattern = value` in a condition.
 *
 * @since 0.0.0
 * @category statements
 */
export class MatchingPatternCondition extends Schema.TaggedClass<
  MatchingPatternCondition,
  { readonly MatchingPatternCondition: unique symbol }
>()("MatchingPatternCondition", {
  pattern: PatternRef,
  initializer: ExprRef
}) {}

/**
 * One comma-separated condition of an `if`, `guard` or `while`.
 *
 * @since 0.0.0
 * @category statements
 */
export const ConditionElement: Schema.Schema<ConditionElement> = Schema.Union([
  OptionalBindingCondition,
  MatchingPatternCondition,
  ExprRef
])

/**
 * @since 0.0.0
 * @category statements
 */
export type ConditionElement = OptionalBindingCondition | MatchingPatternCondition | Expr

/**
 * One pattern of a `case` label, with an optional `where` guard.
 *
 * @since 0.0.0
 * @category statements
 */
export class SwitchCaseItem extends Schema.TaggedClass<SwitchCaseItem, { readonly SwitchCaseItem: unique symbol }>()(
  "SwitchCaseItem",
  {
    pattern: PatternRef,
    whereClause: Schema.optionalKey(ExprRef)
  }
) {}

/**
 * A `case` of a `switch`, or its `default` when `items` is absent. Swift
 * requires at least one statement; use `break` for none.
 *
 * @since 0.0.0
 * @category statements
 */
export class SwitchCase extends Schema.TaggedClass<SwitchCase, { readonly SwitchCase: unique symbol }>()("SwitchCase", {
  items: Schema.optionalKey(Schema.NonEmptyArray(SwitchCaseItem)),
  statements: Schema.NonEmptyArray(StmtRef),
  ...Trivia.fields
}) {}

/**
 * An expression used as a statement, such as a call or an assignment, or a
 * value in a result-builder body.
 *
 * @since 0.0.0
 * @category statements
 */
export class ExpressionStmt extends Schema.TaggedClass<ExpressionStmt, { readonly ExpressionStmt: unique symbol }>()(
  "ExpressionStmt",
  {
    expression: ExprRef,
    ...Trivia.fields
  }
) {}

/**
 * `guard conditions else { … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class GuardStmt extends Schema.TaggedClass<GuardStmt, { readonly GuardStmt: unique symbol }>()("GuardStmt", {
  conditions: Schema.NonEmptyArray(ConditionElement),
  body: Schema.Array(StmtRef),
  ...Trivia.fields
}) {}

/**
 * `for pattern in sequence where condition { … }`, with `try` and `await`
 * for async sequences.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForStmt extends Schema.TaggedClass<ForStmt, { readonly ForStmt: unique symbol }>()("ForStmt", {
  try: Schema.optionalKey(Schema.Boolean),
  await: Schema.optionalKey(Schema.Boolean),
  pattern: PatternRef,
  type: Schema.optionalKey(TypeRef),
  sequence: ExprRef,
  whereClause: Schema.optionalKey(ExprRef),
  body: Schema.Array(StmtRef),
  ...Trivia.fields
}) {}

/**
 * `while conditions { … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class WhileStmt extends Schema.TaggedClass<WhileStmt, { readonly WhileStmt: unique symbol }>()("WhileStmt", {
  conditions: Schema.NonEmptyArray(ConditionElement),
  body: Schema.Array(StmtRef),
  ...Trivia.fields
}) {}

/**
 * `repeat { … } while condition`.
 *
 * @since 0.0.0
 * @category statements
 */
export class RepeatStmt extends Schema.TaggedClass<RepeatStmt, { readonly RepeatStmt: unique symbol }>()("RepeatStmt", {
  body: Schema.Array(StmtRef),
  condition: ExprRef,
  ...Trivia.fields
}) {}

/**
 * `return` or `return value`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ReturnStmt extends Schema.TaggedClass<ReturnStmt, { readonly ReturnStmt: unique symbol }>()("ReturnStmt", {
  expression: Schema.optionalKey(ExprRef),
  ...Trivia.fields
}) {}

/**
 * `throw error`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ThrowStmt extends Schema.TaggedClass<ThrowStmt, { readonly ThrowStmt: unique symbol }>()("ThrowStmt", {
  expression: ExprRef,
  ...Trivia.fields
}) {}

/**
 * `defer { … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class DeferStmt extends Schema.TaggedClass<DeferStmt, { readonly DeferStmt: unique symbol }>()("DeferStmt", {
  body: Schema.Array(StmtRef),
  ...Trivia.fields
}) {}

/**
 * One pattern of a `catch` clause, with an optional `where` guard.
 *
 * @since 0.0.0
 * @category statements
 */
export class CatchItem extends Schema.TaggedClass<CatchItem, { readonly CatchItem: unique symbol }>()("CatchItem", {
  pattern: PatternRef,
  whereClause: Schema.optionalKey(ExprRef)
}) {}

/**
 * `catch patterns { … }`; with no items it catches everything as `error`.
 *
 * @since 0.0.0
 * @category statements
 */
export class CatchClause extends Schema.TaggedClass<CatchClause, { readonly CatchClause: unique symbol }>()(
  "CatchClause",
  {
    catchItems: Schema.Array(CatchItem),
    body: Schema.Array(StmtRef)
  }
) {}

/**
 * `do { … } catch { … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class DoStmt extends Schema.TaggedClass<DoStmt, { readonly DoStmt: unique symbol }>()("DoStmt", {
  body: Schema.Array(StmtRef),
  catchClauses: Schema.Array(CatchClause),
  ...Trivia.fields
}) {}

/**
 * `break`, optionally to a label.
 *
 * @since 0.0.0
 * @category statements
 */
export class BreakStmt extends Schema.TaggedClass<BreakStmt, { readonly BreakStmt: unique symbol }>()("BreakStmt", {
  label: Schema.optionalKey(SwiftIdentifier),
  ...Trivia.fields
}) {}

/**
 * `continue`, optionally to a label.
 *
 * @since 0.0.0
 * @category statements
 */
export class ContinueStmt extends Schema.TaggedClass<ContinueStmt, { readonly ContinueStmt: unique symbol }>()(
  "ContinueStmt",
  {
    label: Schema.optionalKey(SwiftIdentifier),
    ...Trivia.fields
  }
) {}

/**
 * `fallthrough`.
 *
 * @since 0.0.0
 * @category statements
 */
export class FallThroughStmt extends Schema.TaggedClass<FallThroughStmt, { readonly FallThroughStmt: unique symbol }>()(
  "FallThroughStmt",
  {
    ...Trivia.fields
  }
) {}

/**
 * `label: statement`, naming a loop or `if` for `break` and `continue`.
 *
 * @since 0.0.0
 * @category statements
 */
export class LabeledStmt extends Schema.TaggedClass<LabeledStmt, { readonly LabeledStmt: unique symbol }>()(
  "LabeledStmt",
  {
    label: SwiftIdentifier,
    statement: StmtRef,
    ...Trivia.fields
  }
) {}

// Declarations ------------------------------------------------------------------

const MemberDeclRef = Schema.suspend((): Schema.Schema<MemberDecl> => MemberDecl)

/**
 * A declaration modifier: an access level (optionally for the setter alone,
 * as `private(set)`) or one of Swift's other contextual modifiers.
 *
 * @since 0.0.0
 * @category declarations
 */
export const DeclModifier = Schema.Literals([
  "open",
  "public",
  "package",
  "internal",
  "fileprivate",
  "private",
  "public(set)",
  "package(set)",
  "internal(set)",
  "fileprivate(set)",
  "private(set)",
  "static",
  "class",
  "final",
  "override",
  "required",
  "convenience",
  "mutating",
  "nonmutating",
  "lazy",
  "weak",
  "unowned",
  "dynamic",
  "optional",
  "indirect",
  "nonisolated",
  "consuming",
  "borrowing"
])

/**
 * @since 0.0.0
 * @category declarations
 */
export type DeclModifier = typeof DeclModifier.Type

// What every declaration may carry: attributes, modifiers and comments.
const declFields = {
  attributes: Schema.optionalKey(Schema.Array(Attribute)),
  modifiers: Schema.optionalKey(Schema.Array(DeclModifier)),
  ...Trivia.fields
}

/**
 * `import Module.Submodule`, or `import struct Module.Name` for one
 * declaration.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ImportDecl extends Schema.TaggedClass<ImportDecl, { readonly ImportDecl: unique symbol }>()("ImportDecl", {
  ...declFields,
  importKind: Schema.optionalKey(
    Schema.Literals(["typealias", "struct", "class", "enum", "protocol", "let", "var", "func"])
  ),
  path: Schema.NonEmptyArray(SwiftIdentifier)
}) {}

/**
 * `firstName secondName: Type... = default` in a function or initializer.
 * Its attributes are property wrappers (`@Binding`); type attributes such as
 * `@escaping`, and specifiers such as `inout`, go on an `AttributedType`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class FunctionParameter extends Schema.TaggedClass<
  FunctionParameter,
  { readonly FunctionParameter: unique symbol }
>()("FunctionParameter", {
  attributes: Schema.optionalKey(Schema.Array(Attribute)),
  firstName: Schema.Union([SwiftIdentifier, Schema.Literal("_")]),
  secondName: Schema.optionalKey(SwiftIdentifier),
  type: TypeRef,
  ellipsis: Schema.optionalKey(Schema.Boolean),
  defaultValue: Schema.optionalKey(ExprRef)
}) {}

// A body is optional where a protocol requirement has none.
const functionFields = {
  ...declFields,
  genericParameterClause: Schema.optionalKey(GenericParameterClause),
  parameters: Schema.Array(FunctionParameter),
  effectSpecifiers: Schema.optionalKey(EffectSpecifiers),
  genericWhereClause: Schema.optionalKey(GenericWhereClause),
  body: Schema.optionalKey(Schema.Array(StmtRef))
}

/**
 * `func name<T>(parameters) async throws -> Result where … { … }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class FunctionDecl extends Schema.TaggedClass<FunctionDecl, { readonly FunctionDecl: unique symbol }>()(
  "FunctionDecl",
  {
    ...functionFields,
    name: SwiftIdentifier,
    returnType: Schema.optionalKey(TypeRef)
  }
) {}

/**
 * `init(parameters) { … }`, `init?` or `init!`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class InitializerDecl extends Schema.TaggedClass<InitializerDecl, { readonly InitializerDecl: unique symbol }>()(
  "InitializerDecl",
  {
    ...functionFields,
    optionalMark: Schema.optionalKey(Schema.Literals(["?", "!"]))
  }
) {}

/**
 * An accessor: `get`, `set(newValue)`, `willSet`, `didSet` and so on. Without
 * a body it is a protocol requirement, as in `{ get set }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class AccessorDecl extends Schema.TaggedClass<AccessorDecl, { readonly AccessorDecl: unique symbol }>()(
  "AccessorDecl",
  {
    attributes: Schema.optionalKey(Schema.Array(Attribute)),
    modifier: Schema.optionalKey(Schema.Literals(["mutating", "nonmutating"])),
    accessorSpecifier: Schema.Literals(["get", "set", "willSet", "didSet", "init"]),
    parameter: Schema.optionalKey(SwiftIdentifier),
    effectSpecifiers: Schema.optionalKey(EffectSpecifiers),
    body: Schema.optionalKey(Schema.Array(StmtRef))
  }
) {}

/**
 * One binding in a `var` or `let`: `pattern: Type = value`, then accessors or
 * a getter's statements (`{ statements }`).
 *
 * @since 0.0.0
 * @category declarations
 */
export class PatternBinding extends Schema.TaggedClass<PatternBinding, { readonly PatternBinding: unique symbol }>()(
  "PatternBinding",
  {
    pattern: Pattern,
    typeAnnotation: Schema.optionalKey(TypeRef),
    initializer: Schema.optionalKey(ExprRef),
    accessors: Schema.optionalKey(
      Schema.Union([Schema.NonEmptyArray(AccessorDecl), Schema.Struct({ statements: Schema.Array(StmtRef) })])
    )
  }
) {}

/**
 * `var` or `let` with one or more bindings, stored or computed.
 *
 * @since 0.0.0
 * @category declarations
 */
export class VariableDecl extends Schema.TaggedClass<VariableDecl, { readonly VariableDecl: unique symbol }>()(
  "VariableDecl",
  {
    ...declFields,
    bindingSpecifier: Schema.Literals(["let", "var"]),
    bindings: Schema.NonEmptyArray(PatternBinding)
  }
) {}

/**
 * `typealias Name<T> = Type where …`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class TypeAliasDecl extends Schema.TaggedClass<TypeAliasDecl, { readonly TypeAliasDecl: unique symbol }>()(
  "TypeAliasDecl",
  {
    ...declFields,
    name: SwiftIdentifier,
    genericParameterClause: Schema.optionalKey(GenericParameterClause),
    type: TypeRef,
    genericWhereClause: Schema.optionalKey(GenericWhereClause)
  }
) {}

/**
 * `associatedtype Name: Constraint = Default where …`, in a protocol.
 *
 * @since 0.0.0
 * @category declarations
 */
export class AssociatedTypeDecl extends Schema.TaggedClass<
  AssociatedTypeDecl,
  { readonly AssociatedTypeDecl: unique symbol }
>()("AssociatedTypeDecl", {
  ...declFields,
  name: SwiftIdentifier,
  inheritedTypes: Schema.optionalKey(Schema.Array(TypeRef)),
  initializer: Schema.optionalKey(TypeRef),
  genericWhereClause: Schema.optionalKey(GenericWhereClause)
}) {}

/**
 * One associated value of an enum case: `label: Type = default`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumCaseParameter extends Schema.TaggedClass<
  EnumCaseParameter,
  { readonly EnumCaseParameter: unique symbol }
>()("EnumCaseParameter", {
  firstName: Schema.optionalKey(Schema.Union([SwiftIdentifier, Schema.Literal("_")])),
  secondName: Schema.optionalKey(SwiftIdentifier),
  type: TypeRef,
  defaultValue: Schema.optionalKey(ExprRef)
}) {}

/**
 * `name`, `name(associated values)` or `name = rawValue`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumCaseElement extends Schema.TaggedClass<EnumCaseElement, { readonly EnumCaseElement: unique symbol }>()(
  "EnumCaseElement",
  {
    name: SwiftIdentifier,
    parameters: Schema.optionalKey(Schema.Array(EnumCaseParameter)),
    rawValue: Schema.optionalKey(ExprRef)
  }
) {}

/**
 * `case a, b(Int)` inside an enum.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumCaseDecl extends Schema.TaggedClass<EnumCaseDecl, { readonly EnumCaseDecl: unique symbol }>()(
  "EnumCaseDecl",
  {
    ...declFields,
    elements: Schema.NonEmptyArray(EnumCaseElement)
  }
) {}

// The header and body shared by nominal types and extensions.
const nominalFields = {
  ...declFields,
  inheritedTypes: Schema.optionalKey(Schema.Array(TypeRef)),
  genericWhereClause: Schema.optionalKey(GenericWhereClause),
  members: Schema.Array(MemberDeclRef)
}

/**
 * `struct Name<T>: Protocols where … { members }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class StructDecl extends Schema.TaggedClass<StructDecl, { readonly StructDecl: unique symbol }>()("StructDecl", {
  ...nominalFields,
  name: SwiftIdentifier,
  genericParameterClause: Schema.optionalKey(GenericParameterClause)
}) {}

/**
 * `class Name<T>: Superclass, Protocols where … { members }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ClassDecl extends Schema.TaggedClass<ClassDecl, { readonly ClassDecl: unique symbol }>()("ClassDecl", {
  ...nominalFields,
  name: SwiftIdentifier,
  genericParameterClause: Schema.optionalKey(GenericParameterClause)
}) {}

/**
 * `enum Name<T>: RawValue, Protocols where … { cases and members }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumDecl extends Schema.TaggedClass<EnumDecl, { readonly EnumDecl: unique symbol }>()("EnumDecl", {
  ...nominalFields,
  name: SwiftIdentifier,
  genericParameterClause: Schema.optionalKey(GenericParameterClause)
}) {}

/**
 * `protocol Name<Primary>: Protocols where … { requirements }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ProtocolDecl extends Schema.TaggedClass<ProtocolDecl, { readonly ProtocolDecl: unique symbol }>()(
  "ProtocolDecl",
  {
    ...nominalFields,
    name: SwiftIdentifier,
    primaryAssociatedTypes: Schema.optionalKey(Schema.NonEmptyArray(SwiftIdentifier))
  }
) {}

/**
 * `extension Type: Protocols where … { members }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ExtensionDecl extends Schema.TaggedClass<ExtensionDecl, { readonly ExtensionDecl: unique symbol }>()(
  "ExtensionDecl",
  {
    ...nominalFields,
    extendedType: TypeRef
  }
) {}

/**
 * A declaration inside a type, extension or protocol.
 *
 * @since 0.0.0
 * @category declarations
 */
export type MemberDecl =
  | VariableDecl
  | FunctionDecl
  | InitializerDecl
  | TypeAliasDecl
  | AssociatedTypeDecl
  | EnumCaseDecl
  | StructDecl
  | ClassDecl
  | EnumDecl
  | ProtocolDecl

/**
 * @since 0.0.0
 * @category declarations
 */
export const MemberDecl: Schema.Schema<MemberDecl> = Schema.Union([
  VariableDecl,
  FunctionDecl,
  InitializerDecl,
  TypeAliasDecl,
  AssociatedTypeDecl,
  EnumCaseDecl,
  StructDecl,
  ClassDecl,
  EnumDecl,
  ProtocolDecl
])

/**
 * Any declaration.
 *
 * @since 0.0.0
 * @category declarations
 */
export type Decl = ImportDecl | ExtensionDecl | MemberDecl

/**
 * @since 0.0.0
 * @category declarations
 */
export const Decl: Schema.Schema<Decl> = Schema.Union([ImportDecl, ExtensionDecl, MemberDecl])

/**
 * A whole file: imports, declarations and, in a `main.swift`, top-level
 * statements.
 *
 * @since 0.0.0
 * @category declarations
 */
export class SourceFile extends Schema.TaggedClass<SourceFile, { readonly SourceFile: unique symbol }>()("SourceFile", {
  items: Schema.Array(Schema.Union([Decl, StmtRef])),
  ...Trivia.fields
}) {}

/**
 * Any statement, or a declaration that may appear in a code block, which is
 * what a code block holds.
 *
 * @since 0.0.0
 * @category statements
 */
export type Stmt =
  | ExpressionStmt
  | GuardStmt
  | ForStmt
  | WhileStmt
  | RepeatStmt
  | ReturnStmt
  | ThrowStmt
  | DeferStmt
  | DoStmt
  | BreakStmt
  | ContinueStmt
  | FallThroughStmt
  | LabeledStmt
  | VariableDecl
  | FunctionDecl
  | TypeAliasDecl
  | StructDecl
  | ClassDecl
  | EnumDecl

/**
 * @since 0.0.0
 * @category statements
 */
export const Stmt: Schema.Schema<Stmt> = Schema.Union([
  ExpressionStmt,
  GuardStmt,
  ForStmt,
  WhileStmt,
  RepeatStmt,
  ReturnStmt,
  ThrowStmt,
  DeferStmt,
  DoStmt,
  BreakStmt,
  ContinueStmt,
  FallThroughStmt,
  LabeledStmt,
  VariableDecl,
  FunctionDecl,
  TypeAliasDecl,
  StructDecl,
  ClassDecl,
  EnumDecl
])

// Constructors ------------------------------------------------------------------

/**
 * A reference to `name`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const reference = (name: DeclName): DeclReferenceExpr => new DeclReferenceExpr({ baseName: name })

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
    segments: Array.map(parts, (part) =>
      Predicate.isString(part)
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
  genericArguments?: Array.NonEmptyReadonlyArray<Type>
): IdentifierType =>
  genericArguments === undefined ? new IdentifierType({ name }) : new IdentifierType({ name, genericArguments })

/**
 * An expression as a statement.
 *
 * @since 0.0.0
 * @category constructors
 */
export const stmt = (expression: Expr): ExpressionStmt => new ExpressionStmt({ expression })

/**
 * `left op right`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const infix = (leftOperand: Expr, operator: InfixOperator, rightOperand: Expr): InfixOperatorExpr =>
  new InfixOperatorExpr({ leftOperand, operator, rightOperand })

/**
 * `base.name`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const member = (base: Expr, name: DeclName): MemberAccessExpr => new MemberAccessExpr({ base, declName: name })

/**
 * `.name`, with the base inferred from context.
 *
 * @since 0.0.0
 * @category constructors
 */
export const implicitMember = (name: DeclName): MemberAccessExpr => new MemberAccessExpr({ declName: name })

/**
 * A call with unlabelled arguments, or labelled ones as `[label, value]`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const call = (
  callee: Expr,
  args: ReadonlyArray<Expr | readonly [CoreIdentifier.Identifier, Expr]> = [],
  trailingClosure?: ClosureExpr
): FunctionCallExpr => {
  const labeled = Array.map(args, (arg) =>
    "_tag" in arg ? new LabeledExpr({ expression: arg }) : new LabeledExpr({ label: arg[0], expression: arg[1] })
  )
  return trailingClosure === undefined
    ? new FunctionCallExpr({ calledExpression: callee, arguments: labeled })
    : new FunctionCallExpr({ calledExpression: callee, arguments: labeled, trailingClosure })
}

/**
 * A closure with no signature: `{ statements }`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const closure = (statements: ReadonlyArray<Stmt>): ClosureExpr => new ClosureExpr({ statements })
