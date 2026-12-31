/**
 * The Kotlin syntax tree, following the grammar in the Kotlin specification
 * with nodes named after the compiler's PSI where practical. The nodes are
 * mutually recursive (types hold annotations, expressions hold types and
 * declarations), so they share this module.
 *
 * @see https://kotlinlang.org/spec/syntax-and-grammar.html
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Literal from "./Literal.ts"

// A list field that the constructor fills with `[]` when it's left out.
const list = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).pipe(Schema.withConstructorDefault(Effect.succeed([])))

/**
 * A modifier keyword. The printer writes a declaration's modifiers in the
 * order Kotlin's coding conventions recommend, whatever order they come in.
 *
 * @see https://kotlinlang.org/docs/coding-conventions.html#modifiers-order
 * @since 0.0.0
 * @category declarations
 */
export const Modifier = Schema.Literals([
  "public",
  "protected",
  "private",
  "internal",
  "expect",
  "actual",
  "final",
  "open",
  "abstract",
  "sealed",
  "const",
  "external",
  "override",
  "lateinit",
  "tailrec",
  "vararg",
  "noinline",
  "crossinline",
  "suspend",
  "inner",
  "enum",
  "annotation",
  "fun",
  "companion",
  "inline",
  "value",
  "infix",
  "operator",
  "data"
])

/**
 * @since 0.0.0
 * @category declarations
 */
export type Modifier = typeof Modifier.Type

const modifiers = list(Modifier)

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * One segment of a {@link UserType}: a name and its type arguments, such as
 * `Map<K, V>` in `kotlin.collections.Map<K, V>`.
 *
 * @since 0.0.0
 * @category types
 */
export class SimpleUserType extends Schema.TaggedClass<SimpleUserType, { readonly SimpleUserType: unique symbol }>()(
  "SimpleUserType",
  {
    name: Identifier.Identifier,
    typeArguments: Schema.Array(Schema.suspend((): Schema.Schema<TypeArgument> => TypeArgument))
  }
) {}

/**
 * A named type, possibly qualified: `String`, `List<Int>`,
 * `Map.Entry<K, V>`.
 *
 * @since 0.0.0
 * @category types
 */
export class UserType extends Schema.TaggedClass<UserType, { readonly UserType: unique symbol }>()("UserType", {
  segments: Schema.NonEmptyArray(SimpleUserType)
}) {}

/**
 * What an annotation applies to when the place it's written is ambiguous:
 * `@get:JvmName("x")`, or `@file:` for a file annotation.
 *
 * @since 0.0.0
 * @category annotations
 */
export const AnnotationTarget = Schema.Literals([
  "file",
  "property",
  "field",
  "get",
  "set",
  "receiver",
  "param",
  "setparam",
  "delegate"
])

/**
 * @since 0.0.0
 * @category annotations
 */
export type AnnotationTarget = typeof AnnotationTarget.Type

/**
 * An annotation, such as `@Composable`, `@Suppress("UNUSED")` or
 * `@get:JvmName("name")`.
 *
 * @since 0.0.0
 * @category annotations
 */
export class Annotation extends Schema.TaggedClass<Annotation, { readonly Annotation: unique symbol }>()("Annotation", {
  target: Schema.optionalKey(AnnotationTarget),
  type: UserType,
  arguments: list(Schema.suspend((): Schema.Schema<ValueArgument> => ValueArgument))
}) {}

/**
 * A nullable type, `T?`. The printer parenthesises a function, annotated or
 * definitely non-nullable type inside it: `(() -> Unit)?`.
 *
 * @since 0.0.0
 * @category types
 */
export class NullableType extends Schema.TaggedClass<NullableType, { readonly NullableType: unique symbol }>()(
  "NullableType",
  {
    type: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * A function type's parameter: a type, optionally named (`(index: Int) ->
 * Unit`).
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionTypeParameter extends Schema.TaggedClass<
  FunctionTypeParameter,
  { readonly FunctionTypeParameter: unique symbol }
>()("FunctionTypeParameter", {
  name: Schema.optionalKey(Identifier.Identifier),
  type: Schema.suspend((): Schema.Schema<Type> => Type)
}) {}

/**
 * A function type: `(A, B) -> R`, with a receiver `T.() -> R`, and
 * `suspend` when `isSuspend`.
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionType extends Schema.TaggedClass<FunctionType, { readonly FunctionType: unique symbol }>()(
  "FunctionType",
  {
    receiver: Schema.optionalKey(Schema.suspend((): Schema.Schema<Type> => Type)),
    parameters: Schema.Array(FunctionTypeParameter),
    returnType: Schema.suspend((): Schema.Schema<Type> => Type),
    isSuspend: Schema.Boolean
  }
) {}

/**
 * A type with annotations, such as `@Composable () -> Unit`.
 *
 * @since 0.0.0
 * @category types
 */
export class AnnotatedType extends Schema.TaggedClass<AnnotatedType, { readonly AnnotatedType: unique symbol }>()(
  "AnnotatedType",
  {
    annotations: Schema.NonEmptyArray(Annotation),
    type: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * A definitely non-nullable type, `T & Any`, for a type parameter `T`.
 *
 * @since 0.0.0
 * @category types
 */
export class DefinitelyNonNullableType extends Schema.TaggedClass<
  DefinitelyNonNullableType,
  { readonly DefinitelyNonNullableType: unique symbol }
>()("DefinitelyNonNullableType", {
  type: UserType
}) {}

/**
 * Any type.
 *
 * @since 0.0.0
 * @category types
 */
export type Type = UserType | NullableType | FunctionType | AnnotatedType | DefinitelyNonNullableType

/**
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  UserType,
  NullableType,
  FunctionType,
  AnnotatedType,
  DefinitelyNonNullableType
])

/**
 * Use-site variance: `out` for a type that is only produced, `in` for one
 * that is only consumed.
 *
 * @since 0.0.0
 * @category types
 */
export const Variance = Schema.Literals(["invariant", "in", "out"])

/**
 * @since 0.0.0
 * @category types
 */
export type Variance = typeof Variance.Type

/**
 * A type argument with its variance: `T`, `out T` or `in T`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeProjection extends Schema.TaggedClass<TypeProjection, { readonly TypeProjection: unique symbol }>()(
  "TypeProjection",
  {
    variance: Variance,
    type: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * The star projection, `*`.
 *
 * @since 0.0.0
 * @category types
 */
export class StarProjection extends Schema.TaggedClass<StarProjection, { readonly StarProjection: unique symbol }>()(
  "StarProjection",
  {}
) {}

/**
 * A type argument.
 *
 * @since 0.0.0
 * @category types
 */
export type TypeArgument = TypeProjection | StarProjection

/**
 * @since 0.0.0
 * @category types
 */
export const TypeArgument: Schema.Schema<TypeArgument> = Schema.Union([TypeProjection, StarProjection])

// ---------------------------------------------------------------------------
// Type parameters
// ---------------------------------------------------------------------------

/**
 * A declaration's type parameter, such as `out T : Any` or `reified R`.
 * Further bounds go in {@link TypeConstraint}s.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeParameter extends Schema.TaggedClass<TypeParameter, { readonly TypeParameter: unique symbol }>()(
  "TypeParameter",
  {
    annotations: Schema.Array(Annotation),
    isReified: Schema.Boolean,
    variance: Variance,
    name: Identifier.Identifier,
    bound: Schema.optionalKey(Type)
  }
) {}

/**
 * A bound in a `where` clause: `T : Comparable<T>`.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeConstraint extends Schema.TaggedClass<TypeConstraint, { readonly TypeConstraint: unique symbol }>()(
  "TypeConstraint",
  {
    annotations: Schema.Array(Annotation),
    name: Identifier.Identifier,
    bound: Type
  }
) {}

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

const expression = Schema.suspend((): Schema.Schema<Expression> => Expression)

/**
 * A reference to a name: a variable, property, function or class.
 *
 * @since 0.0.0
 * @category expressions
 */
export class NameReference extends Schema.TaggedClass<NameReference, { readonly NameReference: unique symbol }>()(
  "NameReference",
  {
    name: Identifier.Identifier
  }
) {}

/**
 * `this`, or `this@Outer` with a label.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ThisExpression extends Schema.TaggedClass<ThisExpression, { readonly ThisExpression: unique symbol }>()(
  "ThisExpression",
  {
    label: Schema.optionalKey(Identifier.Identifier)
  }
) {}

/**
 * `super`, or `super@Outer` with a label.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SuperExpression extends Schema.TaggedClass<SuperExpression, { readonly SuperExpression: unique symbol }>()(
  "SuperExpression",
  {
    label: Schema.optionalKey(Identifier.Identifier)
  }
) {}

/**
 * A short template entry, `$name`. The printer writes `${name}` instead
 * when the text after it would otherwise run into the name.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SimpleNameStringTemplateEntry extends Schema.TaggedClass<
  SimpleNameStringTemplateEntry,
  { readonly SimpleNameStringTemplateEntry: unique symbol }
>()("SimpleNameStringTemplateEntry", {
  name: Identifier.Identifier
}) {}

/**
 * A block template entry, `${expression}`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class BlockStringTemplateEntry extends Schema.TaggedClass<
  BlockStringTemplateEntry,
  { readonly BlockStringTemplateEntry: unique symbol }
>()("BlockStringTemplateEntry", {
  expression
}) {}

/**
 * A part of a string template: literal text, or an entry whose value is
 * spliced in.
 *
 * @since 0.0.0
 * @category expressions
 */
export const StringTemplateEntry = Schema.Union([
  CoreLiteral.StringLiteral,
  SimpleNameStringTemplateEntry,
  BlockStringTemplateEntry
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type StringTemplateEntry = typeof StringTemplateEntry.Type

/**
 * A string literal (`"…"`) or, when `raw`, a raw string (`"""…"""`), with
 * template entries. Any text prints: the printer escapes what a quoted string
 * can't hold and writes what a raw string can't hold as template entries.
 *
 * @since 0.0.0
 * @category expressions
 */
export class StringTemplate extends Schema.TaggedClass<StringTemplate, { readonly StringTemplate: unique symbol }>()(
  "StringTemplate",
  {
    entries: Schema.Array(StringTemplateEntry),
    raw: Schema.Boolean
  }
) {}

/**
 * A string literal holding `value` as plain text, quoted, or raw with
 * `{ raw: true }`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const string = (value: string, options?: { readonly raw?: boolean }): StringTemplate =>
  new StringTemplate({
    entries: value === "" ? [] : [new CoreLiteral.StringLiteral({ value })],
    raw: options?.raw ?? false
  })

/**
 * A call argument: positional, named (`name = value`) or spread (`*array`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class ValueArgument extends Schema.TaggedClass<ValueArgument, { readonly ValueArgument: unique symbol }>()(
  "ValueArgument",
  {
    name: Schema.optionalKey(Identifier.Identifier),
    isSpread: Schema.Boolean,
    expression
  }
) {}

/**
 * A lambda's parameter: a name, or `_` for one it ignores, with an optional
 * type.
 *
 * @since 0.0.0
 * @category expressions
 */
export class LambdaParameter extends Schema.TaggedClass<LambdaParameter, { readonly LambdaParameter: unique symbol }>()(
  "LambdaParameter",
  {
    name: Schema.Union([Identifier.Identifier, Schema.Literal("_")]),
    type: Schema.optionalKey(Type)
  }
) {}

/**
 * A lambda, `{ a, b -> a + b }`. With no parameters it prints without an
 * arrow, so a single parameter is `it`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class LambdaExpression extends Schema.TaggedClass<
  LambdaExpression,
  { readonly LambdaExpression: unique symbol }
>()("LambdaExpression", {
  parameters: Schema.Array(LambdaParameter),
  statements: Schema.Array(Schema.suspend((): Schema.Schema<Statement> => Statement))
}) {}

/**
 * A labelled lambda, `label@{ … }`, which `return@label` can return from.
 *
 * @since 0.0.0
 * @category expressions
 */
export class LabeledExpression extends Schema.TaggedClass<
  LabeledExpression,
  { readonly LabeledExpression: unique symbol }
>()("LabeledExpression", {
  label: Identifier.Identifier,
  expression: LambdaExpression
}) {}

/**
 * A call: `f(a, b)`, `f<T>()`, or with a trailing lambda, `f(a) { … }` and
 * `f { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class CallExpression extends Schema.TaggedClass<CallExpression, { readonly CallExpression: unique symbol }>()(
  "CallExpression",
  {
    callee: expression,
    typeArguments: Schema.Array(TypeArgument),
    arguments: Schema.Array(ValueArgument),
    trailingLambda: Schema.optionalKey(Schema.Union([LambdaExpression, LabeledExpression]))
  }
) {}

/**
 * Member access, `receiver.selector`, or a safe call, `receiver?.selector`.
 * The selector is a name or a call of a name.
 *
 * @since 0.0.0
 * @category expressions
 */
export class QualifiedExpression extends Schema.TaggedClass<
  QualifiedExpression,
  { readonly QualifiedExpression: unique symbol }
>()(
  "QualifiedExpression",
  Schema.Struct({
    receiver: expression,
    operator: Schema.Literals([".", "?."]),
    selector: Schema.Union([NameReference, CallExpression])
  }).check(
    Schema.makeFilter(
      (self) =>
        !Predicate.isTagged(self.selector, "CallExpression") ||
        Predicate.isTagged(self.selector.callee, "NameReference") ||
        "a qualified call's callee must be a name",
      {
        identifier: "KotlinQualifiedCall",
        title: "Kotlin qualified call",
        description: "a member call whose callee is a name"
      }
    )
  )
) {}

/**
 * Indexing, `array[i, j]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ArrayAccessExpression extends Schema.TaggedClass<
  ArrayAccessExpression,
  { readonly ArrayAccessExpression: unique symbol }
>()("ArrayAccessExpression", {
  array: expression,
  indices: Schema.NonEmptyArray(expression)
}) {}

/**
 * A postfix operation: `x++`, `x--` or `x!!`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PostfixExpression extends Schema.TaggedClass<
  PostfixExpression,
  { readonly PostfixExpression: unique symbol }
>()("PostfixExpression", {
  operator: Schema.Literals(["++", "--", "!!"]),
  operand: expression
}) {}

/**
 * A prefix operation: `-x`, `+x`, `++x`, `--x` or `!x`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PrefixExpression extends Schema.TaggedClass<
  PrefixExpression,
  { readonly PrefixExpression: unique symbol }
>()("PrefixExpression", {
  operator: Schema.Literals(["-", "+", "++", "--", "!"]),
  operand: expression
}) {}

/**
 * The symbolic binary operators, from tightest to loosest: multiplicative,
 * additive, range, elvis, `in`, comparison, equality, `&&` and `||`.
 *
 * @since 0.0.0
 * @category expressions
 */
export const BinaryOperator = Schema.Literals([
  "*",
  "/",
  "%",
  "+",
  "-",
  "..",
  "..<",
  "?:",
  "in",
  "!in",
  "<",
  ">",
  "<=",
  ">=",
  "==",
  "!=",
  "===",
  "!==",
  "&&",
  "||"
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type BinaryOperator = typeof BinaryOperator.Type

/**
 * A binary operation, or an infix function call when the operator is a name
 * (`a shl b`, `1 until n`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class BinaryExpression extends Schema.TaggedClass<
  BinaryExpression,
  { readonly BinaryExpression: unique symbol }
>()("BinaryExpression", {
  left: expression,
  operator: Schema.Union([BinaryOperator, Identifier.Identifier]),
  right: expression
}) {}

/**
 * A type check, `x is T`, or `x !is T` when `isNegated`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IsExpression extends Schema.TaggedClass<IsExpression, { readonly IsExpression: unique symbol }>()(
  "IsExpression",
  {
    left: expression,
    isNegated: Schema.Boolean,
    type: Type
  }
) {}

/**
 * A cast, `x as T`, or a safe cast, `x as? T`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class AsExpression extends Schema.TaggedClass<AsExpression, { readonly AsExpression: unique symbol }>()(
  "AsExpression",
  {
    left: expression,
    isSafe: Schema.Boolean,
    type: Type
  }
) {}

/**
 * A block, `{ … }`, as the body of a control structure.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Block extends Schema.TaggedClass<Block, { readonly Block: unique symbol }>()("Block", {
  statements: Schema.Array(Schema.suspend((): Schema.Schema<Statement> => Statement))
}) {}

/**
 * The body of `if`, `when` branches and loops: a block or a single
 * statement.
 *
 * @since 0.0.0
 * @category expressions
 */
export type ControlStructureBody = Block | Statement

const body = Schema.suspend((): Schema.Schema<ControlStructureBody> => Schema.Union([Block, Statement]))

/**
 * `if`, as a statement or an expression. A missing `else` is only valid as a
 * statement.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IfExpression extends Schema.TaggedClass<IfExpression, { readonly IfExpression: unique symbol }>()(
  "IfExpression",
  {
    condition: expression,
    thenBranch: body,
    elseBranch: Schema.optionalKey(body)
  }
) {}

/**
 * A `when` branch condition that matches a value, `x ->`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class WhenConditionWithExpression extends Schema.TaggedClass<
  WhenConditionWithExpression,
  { readonly WhenConditionWithExpression: unique symbol }
>()("WhenConditionWithExpression", {
  expression
}) {}

/**
 * A `when` branch condition testing membership: `in range ->` or
 * `!in range ->`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class WhenConditionInRange extends Schema.TaggedClass<
  WhenConditionInRange,
  { readonly WhenConditionInRange: unique symbol }
>()("WhenConditionInRange", {
  isNegated: Schema.Boolean,
  expression
}) {}

/**
 * A `when` branch condition testing the type: `is T ->` or `!is T ->`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class WhenConditionIsPattern extends Schema.TaggedClass<
  WhenConditionIsPattern,
  { readonly WhenConditionIsPattern: unique symbol }
>()("WhenConditionIsPattern", {
  isNegated: Schema.Boolean,
  type: Type
}) {}

/**
 * @since 0.0.0
 * @category expressions
 */
export const WhenCondition = Schema.Union([WhenConditionWithExpression, WhenConditionInRange, WhenConditionIsPattern])

/**
 * @since 0.0.0
 * @category expressions
 */
export type WhenCondition = typeof WhenCondition.Type

/**
 * A `when` branch: conditions separated by commas, and its body.
 *
 * @since 0.0.0
 * @category expressions
 */
export class WhenEntry extends Schema.TaggedClass<WhenEntry, { readonly WhenEntry: unique symbol }>()("WhenEntry", {
  conditions: Schema.NonEmptyArray(WhenCondition),
  body,
  ...Trivia.fields
}) {}

/**
 * `when`, with or without a subject, and an optional `else` branch.
 * Conditions other than plain expressions need a subject.
 *
 * @since 0.0.0
 * @category expressions
 */
export class WhenExpression extends Schema.TaggedClass<WhenExpression, { readonly WhenExpression: unique symbol }>()(
  "WhenExpression",
  {
    subject: Schema.optionalKey(expression),
    entries: Schema.Array(WhenEntry),
    else: Schema.optionalKey(body)
  }
) {}

/**
 * A `catch` clause: `catch (e: IOException) { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class CatchClause extends Schema.TaggedClass<CatchClause, { readonly CatchClause: unique symbol }>()(
  "CatchClause",
  {
    name: Identifier.Identifier,
    type: Type,
    block: Block
  }
) {}

/**
 * `try`, with at least one `catch` clause or a `finally` block.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TryExpression extends Schema.TaggedClass<TryExpression, { readonly TryExpression: unique symbol }>()(
  "TryExpression",
  Schema.Struct({
    block: Block,
    catches: Schema.Array(CatchClause),
    finally: Schema.optionalKey(Block)
  }).check(
    Schema.makeFilter(
      (self) =>
        Array.isReadonlyArrayNonEmpty(self.catches) || self.finally !== undefined || "a try needs a catch or a finally",
      {
        identifier: "KotlinTry",
        title: "Kotlin try",
        description: "a try with at least one catch clause or a finally block"
      }
    )
  )
) {}

/**
 * `return`, optionally from a label (`return@forEach`) and with a value.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ReturnExpression extends Schema.TaggedClass<
  ReturnExpression,
  { readonly ReturnExpression: unique symbol }
>()("ReturnExpression", {
  label: Schema.optionalKey(Identifier.Identifier),
  expression: Schema.optionalKey(expression)
}) {}

/**
 * `throw`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ThrowExpression extends Schema.TaggedClass<ThrowExpression, { readonly ThrowExpression: unique symbol }>()(
  "ThrowExpression",
  {
    expression
  }
) {}

/**
 * `break`, optionally to a label (`break@outer`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class BreakExpression extends Schema.TaggedClass<BreakExpression, { readonly BreakExpression: unique symbol }>()(
  "BreakExpression",
  {
    label: Schema.optionalKey(Identifier.Identifier)
  }
) {}

/**
 * `continue`, optionally to a label (`continue@outer`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class ContinueExpression extends Schema.TaggedClass<
  ContinueExpression,
  { readonly ContinueExpression: unique symbol }
>()("ContinueExpression", {
  label: Schema.optionalKey(Identifier.Identifier)
}) {}

/**
 * Any expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export type Expression =
  | Literal.Literal
  | StringTemplate
  | NameReference
  | ThisExpression
  | SuperExpression
  | LambdaExpression
  | LabeledExpression
  | CallExpression
  | QualifiedExpression
  | ArrayAccessExpression
  | PostfixExpression
  | PrefixExpression
  | BinaryExpression
  | IsExpression
  | AsExpression
  | IfExpression
  | WhenExpression
  | TryExpression
  | ReturnExpression
  | ThrowExpression
  | BreakExpression
  | ContinueExpression

/**
 * @since 0.0.0
 * @category expressions
 */
export const Expression: Schema.Schema<Expression> = Schema.Union([
  Literal.CharConstant,
  Literal.IntegerConstant,
  Literal.FloatConstant,
  Literal.BooleanConstant,
  Literal.NullConstant,
  StringTemplate,
  NameReference,
  ThisExpression,
  SuperExpression,
  LambdaExpression,
  LabeledExpression,
  CallExpression,
  QualifiedExpression,
  ArrayAccessExpression,
  PostfixExpression,
  PrefixExpression,
  BinaryExpression,
  IsExpression,
  AsExpression,
  IfExpression,
  WhenExpression,
  TryExpression,
  ReturnExpression,
  ThrowExpression,
  BreakExpression,
  ContinueExpression
])

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

const accessorBody = Schema.Union([Schema.suspend((): Schema.Schema<Block> => Block), expression])

/**
 * A property getter: `get` alone to change only its modifiers or
 * annotations, or `get() = …` and `get() { … }` with a body.
 *
 * @since 0.0.0
 * @category declarations
 */
export class PropertyGetter extends Schema.TaggedClass<PropertyGetter, { readonly PropertyGetter: unique symbol }>()(
  "PropertyGetter",
  {
    annotations: list(Annotation),
    modifiers,
    body: Schema.optionalKey(accessorBody)
  }
) {}

/**
 * A property setter: `private set` alone, or `set(value) { … }` with a
 * body, whose parameter is `value` unless named.
 *
 * @since 0.0.0
 * @category declarations
 */
export class PropertySetter extends Schema.TaggedClass<PropertySetter, { readonly PropertySetter: unique symbol }>()(
  "PropertySetter",
  {
    annotations: list(Annotation),
    modifiers,
    parameter: Schema.optionalKey(Identifier.Identifier),
    body: Schema.optionalKey(accessorBody)
  }
) {}

/**
 * A property, local or a declaration: `val name: Type = value`, `var` when
 * `isVar`, delegated with `by`, an extension with a receiver, and with
 * accessors.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Property extends Schema.TaggedClass<Property, { readonly Property: unique symbol }>()(
  "Property",
  Schema.Struct({
    annotations: list(Annotation),
    modifiers,
    isVar: Schema.Boolean,
    typeParameters: list(TypeParameter),
    receiver: Schema.optionalKey(Type),
    name: Identifier.Identifier,
    type: Schema.optionalKey(Type),
    typeConstraints: list(TypeConstraint),
    initializer: Schema.optionalKey(expression),
    delegate: Schema.optionalKey(expression),
    getter: Schema.optionalKey(PropertyGetter),
    setter: Schema.optionalKey(PropertySetter),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (self) =>
        self.initializer === undefined ||
        self.delegate === undefined ||
        "a property can't have both an initializer and a delegate",
      {
        identifier: "KotlinProperty",
        title: "Kotlin property",
        description: "a property with an initializer or a delegate, not both"
      }
    )
  )
) {}

/**
 * An assignment, `target = value`, or a compound one such as `+=`.
 * Assignments are statements in Kotlin, not expressions.
 *
 * @since 0.0.0
 * @category statements
 */
export class Assignment extends Schema.TaggedClass<Assignment, { readonly Assignment: unique symbol }>()("Assignment", {
  target: expression,
  operator: Schema.Literals(["=", "+=", "-=", "*=", "/=", "%="]),
  value: expression,
  ...Trivia.fields
}) {}

/**
 * A loop variable: a name, or `_` for one the body ignores.
 *
 * @since 0.0.0
 * @category statements
 */
export const LoopVariable = Schema.Union([Identifier.Identifier, Schema.Literal("_")])

/**
 * @since 0.0.0
 * @category statements
 */
export type LoopVariable = typeof LoopVariable.Type

/**
 * `for (x in xs) body`. Several variables destructure each element:
 * `for ((key, value) in map)`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForStatement extends Schema.TaggedClass<ForStatement, { readonly ForStatement: unique symbol }>()(
  "ForStatement",
  {
    label: Schema.optionalKey(Identifier.Identifier),
    variables: Schema.NonEmptyArray(LoopVariable),
    type: Schema.optionalKey(Type),
    range: expression,
    body,
    ...Trivia.fields
  }
) {}

/**
 * `while (condition) body`.
 *
 * @since 0.0.0
 * @category statements
 */
export class WhileStatement extends Schema.TaggedClass<WhileStatement, { readonly WhileStatement: unique symbol }>()(
  "WhileStatement",
  {
    label: Schema.optionalKey(Identifier.Identifier),
    condition: expression,
    body,
    ...Trivia.fields
  }
) {}

/**
 * `do body while (condition)`.
 *
 * @since 0.0.0
 * @category statements
 */
export class DoWhileStatement extends Schema.TaggedClass<
  DoWhileStatement,
  { readonly DoWhileStatement: unique symbol }
>()("DoWhileStatement", {
  label: Schema.optionalKey(Identifier.Identifier),
  body,
  condition: expression,
  ...Trivia.fields
}) {}

/**
 * Any statement: an expression, a local declaration, an assignment or a
 * loop.
 *
 * @since 0.0.0
 * @category statements
 */
export type Statement =
  | Expression
  | Property
  | FunctionDeclaration
  | ClassDeclaration
  | ObjectDeclaration
  | Assignment
  | ForStatement
  | WhileStatement
  | DoWhileStatement

/**
 * @since 0.0.0
 * @category statements
 */
export const Statement: Schema.Schema<Statement> = Schema.Union([
  Expression,
  Property,
  Schema.suspend((): Schema.Schema<FunctionDeclaration> => FunctionDeclaration),
  Schema.suspend((): Schema.Schema<ClassDeclaration> => ClassDeclaration),
  Schema.suspend((): Schema.Schema<ObjectDeclaration> => ObjectDeclaration),
  Assignment,
  ForStatement,
  WhileStatement,
  DoWhileStatement
])

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

/**
 * A function or constructor parameter: `name: Type = default`, with
 * `vararg`, `noinline` or `crossinline` among its modifiers. In a primary
 * constructor, `binding` declares a property too (`val name: Type`).
 *
 * @since 0.0.0
 * @category declarations
 */
export class Parameter extends Schema.TaggedClass<Parameter, { readonly Parameter: unique symbol }>()("Parameter", {
  annotations: list(Annotation),
  modifiers,
  binding: Schema.optionalKey(Schema.Literals(["val", "var"])),
  name: Identifier.Identifier,
  type: Type,
  defaultValue: Schema.optionalKey(expression),
  ...Trivia.fields
}) {}

/**
 * A function: `fun name(parameters): ReturnType` with a block body, an
 * expression body (`= value`), or none when it's abstract. A receiver makes
 * it an extension function.
 *
 * @since 0.0.0
 * @category declarations
 */
export class FunctionDeclaration extends Schema.TaggedClass<
  FunctionDeclaration,
  { readonly FunctionDeclaration: unique symbol }
>()("FunctionDeclaration", {
  annotations: list(Annotation),
  modifiers,
  typeParameters: list(TypeParameter),
  receiver: Schema.optionalKey(Type),
  name: Identifier.Identifier,
  parameters: list(Parameter),
  returnType: Schema.optionalKey(Type),
  typeConstraints: list(TypeConstraint),
  body: Schema.optionalKey(Schema.Union([Block, expression])),
  ...Trivia.fields
}) {}

/**
 * A supertype without a constructor call: an interface, or a class in an
 * interface's or secondary constructor's list.
 *
 * @since 0.0.0
 * @category declarations
 */
export class SuperType extends Schema.TaggedClass<SuperType, { readonly SuperType: unique symbol }>()("SuperType", {
  type: UserType
}) {}

/**
 * A superclass with its constructor call, `Base(arguments)`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class SuperTypeCall extends Schema.TaggedClass<SuperTypeCall, { readonly SuperTypeCall: unique symbol }>()(
  "SuperTypeCall",
  {
    type: UserType,
    arguments: list(ValueArgument)
  }
) {}

/**
 * An interface implemented by delegation, `Interface by delegate`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class DelegatedSuperType extends Schema.TaggedClass<
  DelegatedSuperType,
  { readonly DelegatedSuperType: unique symbol }
>()("DelegatedSuperType", {
  type: UserType,
  delegate: expression
}) {}

/**
 * @since 0.0.0
 * @category declarations
 */
export const SuperTypeEntry = Schema.Union([SuperType, SuperTypeCall, DelegatedSuperType])

/**
 * @since 0.0.0
 * @category declarations
 */
export type SuperTypeEntry = typeof SuperTypeEntry.Type

/**
 * A class's primary constructor. It prints as just its parameter list
 * unless it has annotations or modifiers, which need the `constructor`
 * keyword.
 *
 * @since 0.0.0
 * @category declarations
 */
export class PrimaryConstructor extends Schema.TaggedClass<
  PrimaryConstructor,
  { readonly PrimaryConstructor: unique symbol }
>()("PrimaryConstructor", {
  annotations: list(Annotation),
  modifiers,
  parameters: list(Parameter)
}) {}

/**
 * A secondary constructor, delegating to another with `: this(…)` or to the
 * superclass with `: super(…)`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class SecondaryConstructor extends Schema.TaggedClass<
  SecondaryConstructor,
  { readonly SecondaryConstructor: unique symbol }
>()("SecondaryConstructor", {
  annotations: list(Annotation),
  modifiers,
  parameters: list(Parameter),
  delegation: Schema.optionalKey(
    Schema.Struct({ target: Schema.Literals(["this", "super"]), arguments: Schema.Array(ValueArgument) })
  ),
  body: Schema.optionalKey(Block),
  ...Trivia.fields
}) {}

/**
 * An initializer block, `init { … }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class AnonymousInitializer extends Schema.TaggedClass<
  AnonymousInitializer,
  { readonly AnonymousInitializer: unique symbol }
>()("AnonymousInitializer", {
  body: Block,
  ...Trivia.fields
}) {}

/**
 * A type alias, `typealias Name<T> = Type`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class TypeAlias extends Schema.TaggedClass<TypeAlias, { readonly TypeAlias: unique symbol }>()("TypeAlias", {
  annotations: list(Annotation),
  modifiers,
  name: Identifier.Identifier,
  typeParameters: list(TypeParameter),
  type: Type,
  ...Trivia.fields
}) {}

/**
 * Anything that can be declared in a class body or at the top level of a
 * file (constructors and initializers only in a class).
 *
 * @since 0.0.0
 * @category declarations
 */
export type Declaration =
  | ClassDeclaration
  | ObjectDeclaration
  | FunctionDeclaration
  | Property
  | TypeAlias
  | SecondaryConstructor
  | AnonymousInitializer

/**
 * @since 0.0.0
 * @category declarations
 */
export const Declaration: Schema.Schema<Declaration> = Schema.Union([
  Schema.suspend((): Schema.Schema<ClassDeclaration> => ClassDeclaration),
  Schema.suspend((): Schema.Schema<ObjectDeclaration> => ObjectDeclaration),
  FunctionDeclaration,
  Property,
  TypeAlias,
  SecondaryConstructor,
  AnonymousInitializer
])

/**
 * An enum entry: a name, constructor arguments, and a body overriding
 * members.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumEntry extends Schema.TaggedClass<EnumEntry, { readonly EnumEntry: unique symbol }>()("EnumEntry", {
  annotations: list(Annotation),
  name: Identifier.Identifier,
  arguments: Schema.optionalKey(Schema.Array(ValueArgument)),
  body: Schema.optionalKey(Schema.suspend((): Schema.Schema<ClassBody> => ClassBody)),
  ...Trivia.fields
}) {}

/**
 * A class body: an enum class's entries, then its members.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ClassBody extends Schema.TaggedClass<ClassBody, { readonly ClassBody: unique symbol }>()("ClassBody", {
  enumEntries: list(EnumEntry),
  members: list(Declaration)
}) {}

/**
 * A class or interface. Its other kinds come from modifiers: `data`,
 * `sealed`, `enum`, `value` (with `@JvmInline`), `inner`, `annotation`, and
 * `fun` for a functional interface.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ClassDeclaration extends Schema.TaggedClass<
  ClassDeclaration,
  { readonly ClassDeclaration: unique symbol }
>()("ClassDeclaration", {
  annotations: list(Annotation),
  modifiers,
  kind: Schema.Literals(["class", "interface"]),
  name: Identifier.Identifier,
  typeParameters: list(TypeParameter),
  primaryConstructor: Schema.optionalKey(PrimaryConstructor),
  superTypes: list(SuperTypeEntry),
  typeConstraints: list(TypeConstraint),
  body: Schema.optionalKey(ClassBody),
  ...Trivia.fields
}) {}

/**
 * An object declaration, `object Name`, or a companion object, whose name
 * is optional.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ObjectDeclaration extends Schema.TaggedClass<
  ObjectDeclaration,
  { readonly ObjectDeclaration: unique symbol }
>()("ObjectDeclaration", {
  annotations: list(Annotation),
  modifiers,
  name: Schema.optionalKey(Identifier.Identifier),
  superTypes: list(SuperTypeEntry),
  body: Schema.optionalKey(ClassBody),
  ...Trivia.fields
}) {}

/**
 * An import: `import a.b.C`, `import a.b.*` when `isAllUnder`, or
 * `import a.b.C as D`.
 *
 * @since 0.0.0
 * @category files
 */
export class ImportDirective extends Schema.TaggedClass<ImportDirective, { readonly ImportDirective: unique symbol }>()(
  "ImportDirective",
  Schema.Struct({
    path: Schema.NonEmptyArray(Identifier.Identifier),
    isAllUnder: Schema.Boolean,
    alias: Schema.optionalKey(Identifier.Identifier)
  }).check(
    Schema.makeFilter((self) => !self.isAllUnder || self.alias === undefined || "a star import can't have an alias", {
      identifier: "KotlinImport",
      title: "Kotlin import",
      description: "an import that is either a star import or aliased, not both"
    })
  )
) {}

/**
 * A Kotlin source file: file annotations, a package, imports and
 * declarations.
 *
 * @since 0.0.0
 * @category files
 */
export class SourceFile extends Schema.TaggedClass<SourceFile, { readonly SourceFile: unique symbol }>()("SourceFile", {
  annotations: list(Annotation),
  packageName: Schema.optionalKey(Schema.NonEmptyArray(Identifier.Identifier)),
  imports: list(ImportDirective),
  declarations: list(Declaration),
  ...Trivia.fields
}) {}
