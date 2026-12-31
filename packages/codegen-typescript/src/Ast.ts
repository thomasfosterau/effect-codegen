/**
 * The TypeScript syntax tree, following the TypeScript compiler's own nodes
 * (`ts.SyntaxKind`, and the names `ts.factory` gives them) where practical.
 * The nodes are mutually recursive, so they share this module.
 *
 * @see https://github.com/microsoft/TypeScript/blob/main/src/compiler/types.ts
 * @since 0.0.0
 */
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Identifier from "./Identifier.ts"
import * as Literal from "./Literal.ts"

// A list field that the constructor fills with `[]` when it's left out.
const list = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).pipe(Schema.withConstructorDefault(Effect.succeed([])))

// A flag that the constructor sets to `false` when it's left out.
const flag = Schema.Boolean.pipe(Schema.withConstructorDefault(Effect.succeed(false)))

const type = Schema.suspend((): Schema.Schema<Type> => Type)
const expression = Schema.suspend((): Schema.Schema<Expression> => Expression)
const statement = Schema.suspend((): Schema.Schema<Statement> => Statement)

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * A possibly qualified name, `A` or `A.B.C`, as a type reference or a
 * `typeof` query names it. The first name is a binding; the rest are member
 * names, which may be reserved words.
 *
 * @since 0.0.0
 * @category names
 */
export const EntityName = Schema.NonEmptyArray(CoreIdentifier.Identifier).check(
  Schema.makeFilter((names) => Schema.is(Identifier.Binding)(names[0]) || "a qualified name starts with a binding", {
    identifier: "TypeScriptEntityName",
    title: "TypeScript entity name",
    description: "a binding followed by member names"
  })
)

/**
 * @since 0.0.0
 * @category names
 */
export type EntityName = typeof EntityName.Type

/**
 * A property name computed from an expression, `[Symbol.iterator]`.
 *
 * @since 0.0.0
 * @category names
 */
export class ComputedPropertyName extends Schema.TaggedClass<
  ComputedPropertyName,
  { readonly ComputedPropertyName: unique symbol }
>()("ComputedPropertyName", {
  expression
}) {}

/**
 * A property or member name: an identifier (reserved words allowed), a
 * string or number literal, a computed name or a private name.
 *
 * @since 0.0.0
 * @category names
 */
export const PropertyName = Schema.Union([
  CoreIdentifier.Identifier,
  Literal.StringLiteral,
  Literal.NumericLiteral,
  ComputedPropertyName,
  Identifier.PrivateIdentifier
])

/**
 * @since 0.0.0
 * @category names
 */
export type PropertyName = typeof PropertyName.Type

// ---------------------------------------------------------------------------
// Binding patterns
// ---------------------------------------------------------------------------

const bindingName = Schema.suspend((): Schema.Schema<BindingName> => BindingName)

/**
 * One binding in a destructuring pattern: `a`, `a = 1`, `key: a`,
 * `...rest`, or a nested pattern.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export class BindingElement extends Schema.TaggedClass<BindingElement, { readonly BindingElement: unique symbol }>()(
  "BindingElement",
  {
    isRest: flag,
    propertyName: Schema.optionalKey(PropertyName),
    name: bindingName,
    initializer: Schema.optionalKey(expression)
  }
) {}

/**
 * An object destructuring pattern, `{ a, b: c, ...rest }`.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export class ObjectBindingPattern extends Schema.TaggedClass<
  ObjectBindingPattern,
  { readonly ObjectBindingPattern: unique symbol }
>()("ObjectBindingPattern", {
  elements: list(BindingElement)
}) {}

/**
 * A hole in an array pattern or literal, as in `[, b]`.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export class OmittedExpression extends Schema.TaggedClass<
  OmittedExpression,
  { readonly OmittedExpression: unique symbol }
>()("OmittedExpression", {}) {}

/**
 * An array destructuring pattern, `[a, , b = 1, ...rest]`.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export class ArrayBindingPattern extends Schema.TaggedClass<
  ArrayBindingPattern,
  { readonly ArrayBindingPattern: unique symbol }
>()("ArrayBindingPattern", {
  elements: list(Schema.Union([BindingElement, OmittedExpression]))
}) {}

/**
 * What a declaration binds: a name or a destructuring pattern.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export type BindingName = CoreIdentifier.Identifier | ObjectBindingPattern | ArrayBindingPattern

/**
 * @since 0.0.0
 * @category binding patterns
 */
export const BindingName: Schema.Schema<BindingName> = Schema.Union([
  Identifier.Binding,
  ObjectBindingPattern,
  ArrayBindingPattern
])

// ---------------------------------------------------------------------------
// Type parameters and parameters
// ---------------------------------------------------------------------------

/**
 * A type parameter modifier: `const` (infer a literal type), or `in` and
 * `out` (declared variance). The printer writes them in the order
 * TypeScript requires.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const TypeParameterModifier = Schema.Literals(["const", "in", "out"])

/**
 * @since 0.0.0
 * @category type parameters
 */
export type TypeParameterModifier = typeof TypeParameterModifier.Type

/**
 * A type parameter, `T`, `in out T extends U = V` or `const T`.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeParameter extends Schema.TaggedClass<TypeParameter, { readonly TypeParameter: unique symbol }>()(
  "TypeParameter",
  {
    modifiers: list(TypeParameterModifier),
    name: Identifier.Binding,
    constraint: Schema.optionalKey(type),
    default: Schema.optionalKey(type)
  }
) {}

/**
 * A modifier keyword on a declaration or member. Which ones a node may
 * carry is TypeScript's rule; the printer writes them in the order
 * TypeScript requires.
 *
 * @since 0.0.0
 * @category declarations
 */
export const Modifier = Schema.Literals([
  "export",
  "default",
  "declare",
  "public",
  "protected",
  "private",
  "static",
  "override",
  "abstract",
  "readonly",
  "accessor",
  "async",
  "const"
])

/**
 * @since 0.0.0
 * @category declarations
 */
export type Modifier = typeof Modifier.Type

const modifiers = list(Modifier)

/**
 * A decorator, `@sealed` or `@Component({ … })`, on a class or class
 * member. These are ECMAScript decorators, not TypeScript's legacy
 * `experimentalDecorators`, so parameters can't have them.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Decorator extends Schema.TaggedClass<Decorator, { readonly Decorator: unique symbol }>()("Decorator", {
  expression
}) {}

const decorators = list(Decorator)

/**
 * A parameter: `x: T`, `x?: T`, `x = 1`, `...rest: T[]`, a destructuring
 * pattern, or `this: T` to type the receiver. In a constructor, accessibility
 * and `readonly` modifiers make it a parameter property.
 *
 * @since 0.0.0
 * @category parameters
 */
export class Parameter extends Schema.TaggedClass<Parameter, { readonly Parameter: unique symbol }>()("Parameter", {
  modifiers,
  isRest: flag,
  name: Schema.Union([bindingName, Schema.Literal("this")]),
  isOptional: flag,
  type: Schema.optionalKey(type),
  initializer: Schema.optionalKey(expression)
}) {}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A keyword naming a built-in type.
 *
 * @since 0.0.0
 * @category types
 */
export const TypeKeyword = Schema.Literals([
  "any",
  "unknown",
  "never",
  "void",
  "undefined",
  "null",
  "boolean",
  "number",
  "bigint",
  "string",
  "symbol",
  "object",
  "intrinsic"
])

/**
 * @since 0.0.0
 * @category types
 */
export type TypeKeyword = typeof TypeKeyword.Type

/**
 * A built-in type, such as `string` or `unknown`.
 *
 * @since 0.0.0
 * @category types
 */
export class KeywordType extends Schema.TaggedClass<KeywordType, { readonly KeywordType: unique symbol }>()(
  "KeywordType",
  {
    keyword: TypeKeyword
  }
) {}

/**
 * The polymorphic `this` type.
 *
 * @since 0.0.0
 * @category types
 */
export class ThisType extends Schema.TaggedClass<ThisType, { readonly ThisType: unique symbol }>()("ThisType", {}) {}

/**
 * A named type with optional type arguments: `Date`, `Array<T>`,
 * `React.FC<Props>`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeReference extends Schema.TaggedClass<TypeReference, { readonly TypeReference: unique symbol }>()(
  "TypeReference",
  {
    typeName: EntityName,
    typeArguments: list(type)
  }
) {}

/**
 * A literal type: `"a"`, `1`, `-1`, `10n`, `true` or `null`.
 *
 * @since 0.0.0
 * @category types
 */
export class LiteralType extends Schema.TaggedClass<LiteralType, { readonly LiteralType: unique symbol }>()(
  "LiteralType",
  {
    literal: Schema.Union([
      Literal.StringLiteral,
      Literal.NumericLiteral,
      Literal.BigIntLiteral,
      Literal.BooleanLiteral,
      Literal.NullLiteral
    ])
  }
) {}

/**
 * A type substituted into a template literal type, and the text after it.
 *
 * @since 0.0.0
 * @category types
 */
export class TemplateLiteralTypeSpan extends Schema.TaggedClass<
  TemplateLiteralTypeSpan,
  { readonly TemplateLiteralTypeSpan: unique symbol }
>()("TemplateLiteralTypeSpan", {
  type,
  text: Schema.String
}) {}

/**
 * A template literal type, `` `prefix-${T}` ``: text, then each span's type
 * and the text after it.
 *
 * @since 0.0.0
 * @category types
 */
export class TemplateLiteralType extends Schema.TaggedClass<
  TemplateLiteralType,
  { readonly TemplateLiteralType: unique symbol }
>()("TemplateLiteralType", {
  head: Schema.String,
  spans: Schema.NonEmptyArray(TemplateLiteralTypeSpan)
}) {}

/**
 * An array type, `T[]`.
 *
 * @since 0.0.0
 * @category types
 */
export class ArrayType extends Schema.TaggedClass<ArrayType, { readonly ArrayType: unique symbol }>()("ArrayType", {
  elementType: type
}) {}

/**
 * A labelled tuple element, `name: T`, `name?: T` or `...name: T[]`.
 *
 * @since 0.0.0
 * @category types
 */
export class NamedTupleMember extends Schema.TaggedClass<
  NamedTupleMember,
  { readonly NamedTupleMember: unique symbol }
>()("NamedTupleMember", {
  isRest: flag,
  name: CoreIdentifier.Identifier,
  isOptional: flag,
  type
}) {}

/**
 * An optional tuple element, `T?`.
 *
 * @since 0.0.0
 * @category types
 */
export class OptionalType extends Schema.TaggedClass<OptionalType, { readonly OptionalType: unique symbol }>()(
  "OptionalType",
  {
    type
  }
) {}

/**
 * A rest tuple element, `...T[]`.
 *
 * @since 0.0.0
 * @category types
 */
export class RestType extends Schema.TaggedClass<RestType, { readonly RestType: unique symbol }>()("RestType", {
  type
}) {}

/**
 * A tuple type, `[A, B?, ...C[]]`. Elements are all labelled or none are.
 *
 * @since 0.0.0
 * @category types
 */
export class TupleType extends Schema.TaggedClass<TupleType, { readonly TupleType: unique symbol }>()("TupleType", {
  elements: Schema.Array(type)
    .check(
      Schema.makeFilter(
        (elements) => {
          const named = Array.filter(elements, (element) => Predicate.isTagged(element, "NamedTupleMember")).length
          return named === 0 || named === elements.length || "tuple elements are all labelled or none are"
        },
        {
          identifier: "TypeScriptTupleLabels",
          title: "TypeScript tuple labels",
          description: "tuple elements that are all labelled or all unlabelled"
        }
      )
    )
    .pipe(Schema.withConstructorDefault(Effect.succeed([])))
}) {}

const atLeastTwo = Schema.Array(type).check(Schema.isMinLength(2))

/**
 * A union type, `A | B`.
 *
 * @since 0.0.0
 * @category types
 */
export class UnionType extends Schema.TaggedClass<UnionType, { readonly UnionType: unique symbol }>()("UnionType", {
  types: atLeastTwo
}) {}

/**
 * An intersection type, `A & B`.
 *
 * @since 0.0.0
 * @category types
 */
export class IntersectionType extends Schema.TaggedClass<
  IntersectionType,
  { readonly IntersectionType: unique symbol }
>()("IntersectionType", {
  types: atLeastTwo
}) {}

/**
 * A type predicate, the return type of a type guard or assertion function:
 * `x is T`, `this is T`, `asserts x` or `asserts x is T`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypePredicate extends Schema.TaggedClass<TypePredicate, { readonly TypePredicate: unique symbol }>()(
  "TypePredicate",
  Schema.Struct({
    asserts: flag,
    parameterName: Schema.Union([Identifier.Binding, Schema.Literal("this")]),
    type: Schema.optionalKey(type)
  }).check(
    Schema.makeFilter((self) => self.asserts || self.type !== undefined || "a type guard needs a type", {
      identifier: "TypeScriptTypePredicate",
      title: "TypeScript type predicate",
      description: "an assertion, or a type guard with a type"
    })
  )
) {}

const returnType = Schema.Union([type, TypePredicate])

/**
 * A function type, `<T>(x: T) => U`.
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionType extends Schema.TaggedClass<FunctionType, { readonly FunctionType: unique symbol }>()(
  "FunctionType",
  {
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    type: returnType
  }
) {}

/**
 * A constructor type, `new (x: T) => U` or `abstract new () => U`.
 *
 * @since 0.0.0
 * @category types
 */
export class ConstructorType extends Schema.TaggedClass<ConstructorType, { readonly ConstructorType: unique symbol }>()(
  "ConstructorType",
  {
    isAbstract: flag,
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    type
  }
) {}

/**
 * A property in an object type or interface: `name: T`, `name?: T`,
 * `readonly name: T`.
 *
 * @since 0.0.0
 * @category type members
 */
export class PropertySignature extends Schema.TaggedClass<
  PropertySignature,
  { readonly PropertySignature: unique symbol }
>()("PropertySignature", {
  isReadonly: flag,
  name: PropertyName,
  isOptional: flag,
  type: Schema.optionalKey(type),
  ...Trivia.fields
}) {}

/**
 * A method in an object type or interface, `name<T>(x: T): U`.
 *
 * @since 0.0.0
 * @category type members
 */
export class MethodSignature extends Schema.TaggedClass<MethodSignature, { readonly MethodSignature: unique symbol }>()(
  "MethodSignature",
  {
    name: PropertyName,
    isOptional: flag,
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    type: Schema.optionalKey(returnType),
    ...Trivia.fields
  }
) {}

/**
 * A call signature, `<T>(x: T): U`, making the type callable.
 *
 * @since 0.0.0
 * @category type members
 */
export class CallSignature extends Schema.TaggedClass<CallSignature, { readonly CallSignature: unique symbol }>()(
  "CallSignature",
  {
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    type: Schema.optionalKey(returnType)
  }
) {}

/**
 * A construct signature, `new (x: T): U`.
 *
 * @since 0.0.0
 * @category type members
 */
export class ConstructSignature extends Schema.TaggedClass<
  ConstructSignature,
  { readonly ConstructSignature: unique symbol }
>()("ConstructSignature", {
  typeParameters: list(TypeParameter),
  parameters: list(Parameter),
  type: Schema.optionalKey(type)
}) {}

/**
 * An index signature, `[key: string]: T` or `readonly [key: K]: T`.
 *
 * @since 0.0.0
 * @category type members
 */
export class IndexSignature extends Schema.TaggedClass<IndexSignature, { readonly IndexSignature: unique symbol }>()(
  "IndexSignature",
  {
    isReadonly: flag,
    name: Identifier.Binding,
    keyType: type,
    type
  }
) {}

/**
 * A getter in an object type or interface, `get name(): T`.
 *
 * @since 0.0.0
 * @category type members
 */
export class GetAccessorSignature extends Schema.TaggedClass<
  GetAccessorSignature,
  { readonly GetAccessorSignature: unique symbol }
>()("GetAccessorSignature", {
  name: PropertyName,
  type: Schema.optionalKey(type)
}) {}

/**
 * A setter in an object type or interface, `set name(value: T)`.
 *
 * @since 0.0.0
 * @category type members
 */
export class SetAccessorSignature extends Schema.TaggedClass<
  SetAccessorSignature,
  { readonly SetAccessorSignature: unique symbol }
>()("SetAccessorSignature", {
  name: PropertyName,
  parameter: Parameter
}) {}

/**
 * A member of an object type or interface.
 *
 * @since 0.0.0
 * @category type members
 */
export const TypeElement = Schema.Union([
  PropertySignature,
  MethodSignature,
  CallSignature,
  ConstructSignature,
  IndexSignature,
  GetAccessorSignature,
  SetAccessorSignature
])

/**
 * @since 0.0.0
 * @category type members
 */
export type TypeElement = typeof TypeElement.Type

/**
 * An object type, `{ a: string; b?: number }`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeLiteral extends Schema.TaggedClass<TypeLiteral, { readonly TypeLiteral: unique symbol }>()(
  "TypeLiteral",
  {
    members: list(TypeElement)
  }
) {}

/**
 * A type query, `typeof value` or `typeof a.b<T>`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeQuery extends Schema.TaggedClass<TypeQuery, { readonly TypeQuery: unique symbol }>()("TypeQuery", {
  exprName: EntityName,
  typeArguments: list(type)
}) {}

/**
 * A type operator applied to a type: `keyof T`, `readonly T[]` or
 * `unique symbol`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeOperator extends Schema.TaggedClass<TypeOperator, { readonly TypeOperator: unique symbol }>()(
  "TypeOperator",
  {
    operator: Schema.Literals(["keyof", "readonly", "unique"]),
    type
  }
) {}

/**
 * An indexed access type, `T[K]`.
 *
 * @since 0.0.0
 * @category types
 */
export class IndexedAccessType extends Schema.TaggedClass<
  IndexedAccessType,
  { readonly IndexedAccessType: unique symbol }
>()("IndexedAccessType", {
  objectType: type,
  indexType: type
}) {}

/**
 * A conditional type, `T extends U ? X : Y`.
 *
 * @since 0.0.0
 * @category types
 */
export class ConditionalType extends Schema.TaggedClass<ConditionalType, { readonly ConditionalType: unique symbol }>()(
  "ConditionalType",
  {
    checkType: type,
    extendsType: type,
    trueType: type,
    falseType: type
  }
) {}

/**
 * A type variable inferred in a conditional type's `extends` clause,
 * `infer U` or `infer U extends string`.
 *
 * @since 0.0.0
 * @category types
 */
export class InferType extends Schema.TaggedClass<InferType, { readonly InferType: unique symbol }>()("InferType", {
  name: Identifier.Binding,
  constraint: Schema.optionalKey(type)
}) {}

/**
 * How a mapped type changes a modifier: `add` writes it (`readonly`, `?`),
 * `plus` writes it with `+`, `minus` removes it with `-`.
 *
 * @since 0.0.0
 * @category types
 */
export const MappedModifier = Schema.Literals(["none", "add", "plus", "minus"])

/**
 * @since 0.0.0
 * @category types
 */
export type MappedModifier = typeof MappedModifier.Type

const mappedModifier = MappedModifier.pipe(Schema.withConstructorDefault(Effect.succeed("none" as const)))

/**
 * A mapped type, `{ readonly [K in keyof T as N]?: T[K] }`.
 *
 * @since 0.0.0
 * @category types
 */
export class MappedType extends Schema.TaggedClass<MappedType, { readonly MappedType: unique symbol }>()("MappedType", {
  readonly: mappedModifier,
  name: Identifier.Binding,
  constraint: type,
  nameType: Schema.optionalKey(type),
  optional: mappedModifier,
  type: Schema.optionalKey(type)
}) {}

/**
 * An import type, `import("module").Name<T>`, or `typeof import("module")`.
 *
 * @since 0.0.0
 * @category types
 */
export class ImportType extends Schema.TaggedClass<ImportType, { readonly ImportType: unique symbol }>()("ImportType", {
  isTypeOf: flag,
  argument: Schema.String,
  qualifier: list(CoreIdentifier.Identifier),
  typeArguments: list(type)
}) {}

/**
 * Any type.
 *
 * @since 0.0.0
 * @category types
 */
export type Type =
  | KeywordType
  | ThisType
  | TypeReference
  | LiteralType
  | TemplateLiteralType
  | ArrayType
  | TupleType
  | NamedTupleMember
  | OptionalType
  | RestType
  | UnionType
  | IntersectionType
  | FunctionType
  | ConstructorType
  | TypeLiteral
  | TypeQuery
  | TypeOperator
  | IndexedAccessType
  | ConditionalType
  | InferType
  | MappedType
  | ImportType

/**
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  KeywordType,
  ThisType,
  TypeReference,
  LiteralType,
  TemplateLiteralType,
  ArrayType,
  TupleType,
  NamedTupleMember,
  OptionalType,
  RestType,
  UnionType,
  IntersectionType,
  FunctionType,
  ConstructorType,
  TypeLiteral,
  TypeQuery,
  TypeOperator,
  IndexedAccessType,
  ConditionalType,
  InferType,
  MappedType,
  ImportType
])

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

/**
 * A reference to a binding, `value`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IdentifierReference extends Schema.TaggedClass<
  IdentifierReference,
  { readonly IdentifierReference: unique symbol }
>()("IdentifierReference", {
  name: Identifier.Binding
}) {}

/**
 * `this`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ThisExpression extends Schema.TaggedClass<ThisExpression, { readonly ThisExpression: unique symbol }>()(
  "ThisExpression",
  {}
) {}

/**
 * `super`, as the callee of a constructor call or the object of a member
 * access.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SuperExpression extends Schema.TaggedClass<SuperExpression, { readonly SuperExpression: unique symbol }>()(
  "SuperExpression",
  {}
) {}

/**
 * An expression substituted into a template literal, and the text after it.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TemplateSpan extends Schema.TaggedClass<TemplateSpan, { readonly TemplateSpan: unique symbol }>()(
  "TemplateSpan",
  {
    expression,
    text: Schema.String
  }
) {}

/**
 * A template literal, `` `text ${value} more` ``: the text before the first
 * substitution, then each substitution and the text after it. With no spans
 * it is a plain template string.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TemplateExpression extends Schema.TaggedClass<
  TemplateExpression,
  { readonly TemplateExpression: unique symbol }
>()("TemplateExpression", {
  head: Schema.String,
  spans: list(TemplateSpan)
}) {}

/**
 * A tagged template, `` html`<p>${text}</p>` ``.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TaggedTemplateExpression extends Schema.TaggedClass<
  TaggedTemplateExpression,
  { readonly TaggedTemplateExpression: unique symbol }
>()("TaggedTemplateExpression", {
  tag: expression,
  typeArguments: list(type),
  template: TemplateExpression
}) {}

/**
 * A spread in an array literal or argument list, `...items`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SpreadElement extends Schema.TaggedClass<SpreadElement, { readonly SpreadElement: unique symbol }>()(
  "SpreadElement",
  {
    expression
  }
) {}

/**
 * An array literal, `[a, ...rest, , b]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ArrayLiteralExpression extends Schema.TaggedClass<
  ArrayLiteralExpression,
  { readonly ArrayLiteralExpression: unique symbol }
>()("ArrayLiteralExpression", {
  elements: Schema.Array(Schema.Union([expression, SpreadElement, OmittedExpression]))
}) {}

/**
 * A property in an object literal, `name: value`.
 *
 * @since 0.0.0
 * @category object literals
 */
export class PropertyAssignment extends Schema.TaggedClass<
  PropertyAssignment,
  { readonly PropertyAssignment: unique symbol }
>()("PropertyAssignment", {
  name: PropertyName,
  initializer: expression
}) {}

/**
 * A shorthand property in an object literal, `{ name }`.
 *
 * @since 0.0.0
 * @category object literals
 */
export class ShorthandPropertyAssignment extends Schema.TaggedClass<
  ShorthandPropertyAssignment,
  { readonly ShorthandPropertyAssignment: unique symbol }
>()("ShorthandPropertyAssignment", {
  name: Identifier.Binding
}) {}

/**
 * A spread in an object literal, `{ ...other }`.
 *
 * @since 0.0.0
 * @category object literals
 */
export class SpreadAssignment extends Schema.TaggedClass<
  SpreadAssignment,
  { readonly SpreadAssignment: unique symbol }
>()("SpreadAssignment", {
  expression
}) {}

/**
 * A block of statements, `{ … }`, as a statement or a function body.
 *
 * @since 0.0.0
 * @category statements
 */
export class Block extends Schema.TaggedClass<Block, { readonly Block: unique symbol }>()("Block", {
  statements: Schema.Array(statement)
}) {}

/**
 * A method in an object literal or class, `name(x) { … }`,
 * `async *name() { … }`. Without a body it is an overload or an abstract
 * method.
 *
 * @since 0.0.0
 * @category object literals
 */
export class MethodDeclaration extends Schema.TaggedClass<
  MethodDeclaration,
  { readonly MethodDeclaration: unique symbol }
>()("MethodDeclaration", {
  decorators,
  modifiers,
  isGenerator: flag,
  name: PropertyName,
  isOptional: flag,
  typeParameters: list(TypeParameter),
  parameters: list(Parameter),
  type: Schema.optionalKey(returnType),
  body: Schema.optionalKey(Block),
  ...Trivia.fields
}) {}

/**
 * A getter in an object literal or class, `get name() { … }`.
 *
 * @since 0.0.0
 * @category object literals
 */
export class GetAccessorDeclaration extends Schema.TaggedClass<
  GetAccessorDeclaration,
  { readonly GetAccessorDeclaration: unique symbol }
>()("GetAccessorDeclaration", {
  decorators,
  modifiers,
  name: PropertyName,
  type: Schema.optionalKey(type),
  body: Schema.optionalKey(Block),
  ...Trivia.fields
}) {}

/**
 * A setter in an object literal or class, `set name(value) { … }`.
 *
 * @since 0.0.0
 * @category object literals
 */
export class SetAccessorDeclaration extends Schema.TaggedClass<
  SetAccessorDeclaration,
  { readonly SetAccessorDeclaration: unique symbol }
>()("SetAccessorDeclaration", {
  decorators,
  modifiers,
  name: PropertyName,
  parameter: Parameter,
  body: Schema.optionalKey(Block),
  ...Trivia.fields
}) {}

/**
 * A member of an object literal.
 *
 * @since 0.0.0
 * @category object literals
 */
export const ObjectLiteralElement = Schema.Union([
  PropertyAssignment,
  ShorthandPropertyAssignment,
  SpreadAssignment,
  MethodDeclaration,
  GetAccessorDeclaration,
  SetAccessorDeclaration
])

/**
 * @since 0.0.0
 * @category object literals
 */
export type ObjectLiteralElement = typeof ObjectLiteralElement.Type

/**
 * An object literal, `{ a: 1, b, ...rest, method() {} }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ObjectLiteralExpression extends Schema.TaggedClass<
  ObjectLiteralExpression,
  { readonly ObjectLiteralExpression: unique symbol }
>()("ObjectLiteralExpression", {
  properties: list(ObjectLiteralElement).check(
    Schema.makeFilter(
      (properties) =>
        Array.every(
          properties,
          (property) => !("decorators" in property) || Array.isReadonlyArrayEmpty(property.decorators)
        ) || "only class members can be decorated",
      {
        identifier: "TypeScriptObjectLiteralMembers",
        title: "TypeScript object literal members",
        description: "object literal members without decorators"
      }
    )
  )
}) {}

/**
 * A property access, `object.name`, `object?.name` or `this.#field`. The
 * name may be a reserved word.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PropertyAccessExpression extends Schema.TaggedClass<
  PropertyAccessExpression,
  { readonly PropertyAccessExpression: unique symbol }
>()("PropertyAccessExpression", {
  expression,
  isOptional: flag,
  name: Schema.Union([CoreIdentifier.Identifier, Identifier.PrivateIdentifier])
}) {}

/**
 * An element access, `object[index]` or `object?.[index]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ElementAccessExpression extends Schema.TaggedClass<
  ElementAccessExpression,
  { readonly ElementAccessExpression: unique symbol }
>()("ElementAccessExpression", {
  expression,
  isOptional: flag,
  argumentExpression: expression
}) {}

const argument = Schema.Union([expression, SpreadElement])

/**
 * A call, `f(a, ...rest)`, `f<T>(x)` or `f?.(x)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class CallExpression extends Schema.TaggedClass<CallExpression, { readonly CallExpression: unique symbol }>()(
  "CallExpression",
  {
    expression,
    isOptional: flag,
    typeArguments: list(type),
    arguments: list(argument)
  }
) {}

/**
 * A constructor call, `new Map<K, V>(entries)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class NewExpression extends Schema.TaggedClass<NewExpression, { readonly NewExpression: unique symbol }>()(
  "NewExpression",
  {
    expression,
    typeArguments: list(type),
    arguments: list(argument)
  }
) {}

/**
 * A dynamic import, `import("./module.js")`, with optional import options.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ImportCall extends Schema.TaggedClass<ImportCall, { readonly ImportCall: unique symbol }>()("ImportCall", {
  argument: expression,
  options: Schema.optionalKey(expression)
}) {}

/**
 * A meta property, `import.meta` or `new.target`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class MetaProperty extends Schema.TaggedClass<MetaProperty, { readonly MetaProperty: unique symbol }>()(
  "MetaProperty",
  {
    property: Schema.Literals(["import.meta", "new.target"])
  }
) {}

/**
 * A non-null assertion, `value!`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class NonNullExpression extends Schema.TaggedClass<
  NonNullExpression,
  { readonly NonNullExpression: unique symbol }
>()("NonNullExpression", {
  expression
}) {}

/**
 * An instantiation expression, `make<string>`, fixing a generic function's
 * type arguments without calling it.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ExpressionWithTypeArguments extends Schema.TaggedClass<
  ExpressionWithTypeArguments,
  { readonly ExpressionWithTypeArguments: unique symbol }
>()("ExpressionWithTypeArguments", {
  expression,
  typeArguments: Schema.NonEmptyArray(type)
}) {}

/**
 * A function expression, `function name(x) { … }`, possibly async or a
 * generator.
 *
 * @since 0.0.0
 * @category expressions
 */
export class FunctionExpression extends Schema.TaggedClass<
  FunctionExpression,
  { readonly FunctionExpression: unique symbol }
>()("FunctionExpression", {
  isAsync: flag,
  isGenerator: flag,
  name: Schema.optionalKey(Identifier.Binding),
  typeParameters: list(TypeParameter),
  parameters: list(Parameter),
  type: Schema.optionalKey(returnType),
  body: Block
}) {}

/**
 * An arrow function, `(x) => x + 1` or `async (x): Promise<T> => { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ArrowFunction extends Schema.TaggedClass<ArrowFunction, { readonly ArrowFunction: unique symbol }>()(
  "ArrowFunction",
  {
    isAsync: flag,
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    type: Schema.optionalKey(returnType),
    body: Schema.Union([Block, expression])
  }
) {}

/**
 * A prefix operator: arithmetic, logical and bitwise negation, and
 * increment and decrement.
 *
 * @since 0.0.0
 * @category expressions
 */
export const PrefixUnaryOperator = Schema.Literals(["+", "-", "!", "~", "++", "--"])

/**
 * @since 0.0.0
 * @category expressions
 */
export type PrefixUnaryOperator = typeof PrefixUnaryOperator.Type

/**
 * A prefix operation, `-x`, `!done` or `++i`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PrefixUnaryExpression extends Schema.TaggedClass<
  PrefixUnaryExpression,
  { readonly PrefixUnaryExpression: unique symbol }
>()("PrefixUnaryExpression", {
  operator: PrefixUnaryOperator,
  operand: expression
}) {}

/**
 * A postfix increment or decrement, `i++`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PostfixUnaryExpression extends Schema.TaggedClass<
  PostfixUnaryExpression,
  { readonly PostfixUnaryExpression: unique symbol }
>()("PostfixUnaryExpression", {
  operand: expression,
  operator: Schema.Literals(["++", "--"])
}) {}

/**
 * `typeof value`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TypeOfExpression extends Schema.TaggedClass<
  TypeOfExpression,
  { readonly TypeOfExpression: unique symbol }
>()("TypeOfExpression", {
  expression
}) {}

/**
 * `void value`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class VoidExpression extends Schema.TaggedClass<VoidExpression, { readonly VoidExpression: unique symbol }>()(
  "VoidExpression",
  {
    expression
  }
) {}

/**
 * `delete object.property`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DeleteExpression extends Schema.TaggedClass<
  DeleteExpression,
  { readonly DeleteExpression: unique symbol }
>()("DeleteExpression", {
  expression
}) {}

/**
 * `await promise`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class AwaitExpression extends Schema.TaggedClass<AwaitExpression, { readonly AwaitExpression: unique symbol }>()(
  "AwaitExpression",
  {
    expression
  }
) {}

/**
 * `yield`, `yield value` or `yield* iterable`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class YieldExpression extends Schema.TaggedClass<YieldExpression, { readonly YieldExpression: unique symbol }>()(
  "YieldExpression",
  {
    isDelegate: flag,
    expression: Schema.optionalKey(expression)
  }
) {}

/**
 * A binary operator: arithmetic, comparison, logical, bitwise, `in`,
 * `instanceof`, the comma operator, and every assignment operator.
 *
 * @since 0.0.0
 * @category expressions
 */
export const BinaryOperator = Schema.Literals([
  "**",
  "*",
  "/",
  "%",
  "+",
  "-",
  "<<",
  ">>",
  ">>>",
  "<",
  ">",
  "<=",
  ">=",
  "instanceof",
  "in",
  "==",
  "!=",
  "===",
  "!==",
  "&",
  "^",
  "|",
  "&&",
  "||",
  "??",
  "=",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "**=",
  "<<=",
  ">>=",
  ">>>=",
  "&=",
  "^=",
  "|=",
  "&&=",
  "||=",
  "??=",
  ","
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type BinaryOperator = typeof BinaryOperator.Type

/**
 * A binary operation or assignment, `a + b`, `x ??= y`, `[a, b] = [b, a]`.
 * `left` may be a private name only for `#field in object`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class BinaryExpression extends Schema.TaggedClass<
  BinaryExpression,
  { readonly BinaryExpression: unique symbol }
>()("BinaryExpression", {
  left: expression,
  operator: BinaryOperator,
  right: expression
}) {}

/**
 * A conditional expression, `condition ? whenTrue : whenFalse`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ConditionalExpression extends Schema.TaggedClass<
  ConditionalExpression,
  { readonly ConditionalExpression: unique symbol }
>()("ConditionalExpression", {
  condition: expression,
  whenTrue: expression,
  whenFalse: expression
}) {}

/**
 * A type assertion, `value as T`, or `value as const`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class AsExpression extends Schema.TaggedClass<AsExpression, { readonly AsExpression: unique symbol }>()(
  "AsExpression",
  {
    expression,
    type: Schema.Union([type, Schema.Literal("const")])
  }
) {}

/**
 * A `satisfies` check, `value satisfies T`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SatisfiesExpression extends Schema.TaggedClass<
  SatisfiesExpression,
  { readonly SatisfiesExpression: unique symbol }
>()("SatisfiesExpression", {
  expression,
  type
}) {}

// ---------------------------------------------------------------------------
// JSX
// ---------------------------------------------------------------------------

/**
 * A JSX name: an identifier that may also hold `-`, as in `data-id` or
 * `my-element`. Reserved words are fine.
 *
 * @since 0.0.0
 * @category jsx
 */
export const JsxName = Schema.String.check(
  Schema.makeFilter((name) => /^[\p{ID_Start}$_][\p{ID_Continue}$\-‌‍]*$/u.test(name) || "not a JSX name", {
    identifier: "TypeScriptJsxName",
    title: "TypeScript JSX name",
    description: "an identifier that may contain hyphens"
  })
)

/**
 * @since 0.0.0
 * @category jsx
 */
export type JsxName = typeof JsxName.Type

/**
 * A plain tag or attribute name, `div`, `my-element` or `aria-label`.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxIdentifier extends Schema.TaggedClass<JsxIdentifier, { readonly JsxIdentifier: unique symbol }>()(
  "JsxIdentifier",
  {
    name: JsxName
  }
) {}

/**
 * A namespaced tag or attribute name, `svg:rect` or `xlink:href`.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxNamespacedName extends Schema.TaggedClass<
  JsxNamespacedName,
  { readonly JsxNamespacedName: unique symbol }
>()("JsxNamespacedName", {
  namespace: JsxName,
  name: JsxName
}) {}

/**
 * A tag name: an intrinsic element (`div`), a namespaced one, or a
 * component, `Button` or `Menu.Item`, named by a binding and its members.
 *
 * @since 0.0.0
 * @category jsx
 */
export const JsxTagName = Schema.Union([JsxIdentifier, JsxNamespacedName, EntityName])

/**
 * @since 0.0.0
 * @category jsx
 */
export type JsxTagName = typeof JsxTagName.Type

/**
 * An expression in braces, `{value}` as an attribute value or child, or an
 * empty `{}` as a child.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxExpression extends Schema.TaggedClass<JsxExpression, { readonly JsxExpression: unique symbol }>()(
  "JsxExpression",
  {
    expression: Schema.optionalKey(expression)
  }
) {}

/**
 * Text between tags. `text` is the string the element receives: the printer
 * escapes `{`, `}`, `<`, `>` and `&`, and writes whitespace so the JSX
 * whitespace rules keep it.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxText extends Schema.TaggedClass<JsxText, { readonly JsxText: unique symbol }>()("JsxText", {
  text: Schema.String
}) {}

const jsxChild = Schema.suspend((): Schema.Schema<JsxChild> => JsxChild)

/**
 * An attribute, `name="text"`, `name={value}`, or `name` alone for `true`.
 * A string value is written in double quotes unless it holds one, and can't
 * hold both kinds of quote; its `&` is written as `&amp;`.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxAttribute extends Schema.TaggedClass<JsxAttribute, { readonly JsxAttribute: unique symbol }>()(
  "JsxAttribute",
  {
    name: Schema.Union([JsxIdentifier, JsxNamespacedName]),
    initializer: Schema.optionalKey(
      Schema.Union([
        Literal.StringLiteral.check(
          Schema.makeFilter(
            (literal) =>
              !(literal.value.includes('"') && literal.value.includes("'")) ||
              "a JSX attribute string can't hold both quotes",
            {
              identifier: "TypeScriptJsxAttributeString",
              title: "TypeScript JSX attribute string",
              description: "a string without both kinds of quote"
            }
          )
        ),
        JsxExpression.check(
          Schema.makeFilter(
            (value) => value.expression !== undefined || "a JSX attribute can't be an empty expression",
            {
              identifier: "TypeScriptJsxAttributeExpression",
              title: "TypeScript JSX attribute expression",
              description: "a non-empty JSX expression"
            }
          )
        )
      ])
    )
  }
) {}

/**
 * A spread attribute, `{...props}`.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxSpreadAttribute extends Schema.TaggedClass<
  JsxSpreadAttribute,
  { readonly JsxSpreadAttribute: unique symbol }
>()("JsxSpreadAttribute", {
  expression
}) {}

/**
 * An element, `<Tag<T> a="1" {...rest}>children</Tag>`. Without children it
 * prints self-closing, `<Tag />`.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxElement extends Schema.TaggedClass<JsxElement, { readonly JsxElement: unique symbol }>()("JsxElement", {
  tagName: JsxTagName,
  typeArguments: list(type),
  attributes: list(Schema.Union([JsxAttribute, JsxSpreadAttribute])),
  children: Schema.Array(jsxChild)
}) {}

/**
 * A fragment, `<>children</>`.
 *
 * @since 0.0.0
 * @category jsx
 */
export class JsxFragment extends Schema.TaggedClass<JsxFragment, { readonly JsxFragment: unique symbol }>()(
  "JsxFragment",
  {
    children: Schema.Array(jsxChild)
  }
) {}

/**
 * A child of an element or fragment.
 *
 * @since 0.0.0
 * @category jsx
 */
export type JsxChild = JsxText | JsxExpression | JsxElement | JsxFragment

/**
 * @since 0.0.0
 * @category jsx
 */
export const JsxChild: Schema.Schema<JsxChild> = Schema.Union([JsxText, JsxExpression, JsxElement, JsxFragment])

/**
 * Any expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export type Expression =
  | Literal.Literal
  | IdentifierReference
  | Identifier.PrivateIdentifier
  | ThisExpression
  | SuperExpression
  | TemplateExpression
  | TaggedTemplateExpression
  | ArrayLiteralExpression
  | ObjectLiteralExpression
  | PropertyAccessExpression
  | ElementAccessExpression
  | CallExpression
  | NewExpression
  | ImportCall
  | MetaProperty
  | NonNullExpression
  | ExpressionWithTypeArguments
  | FunctionExpression
  | ArrowFunction
  | PrefixUnaryExpression
  | PostfixUnaryExpression
  | TypeOfExpression
  | VoidExpression
  | DeleteExpression
  | AwaitExpression
  | YieldExpression
  | BinaryExpression
  | ConditionalExpression
  | AsExpression
  | SatisfiesExpression
  | JsxElement
  | JsxFragment

/**
 * @since 0.0.0
 * @category expressions
 */
export const Expression: Schema.Schema<Expression> = Schema.Union([
  Literal.StringLiteral,
  Literal.NumericLiteral,
  Literal.BigIntLiteral,
  Literal.BooleanLiteral,
  Literal.NullLiteral,
  Literal.RegularExpressionLiteral,
  IdentifierReference,
  Identifier.PrivateIdentifier,
  ThisExpression,
  SuperExpression,
  TemplateExpression,
  TaggedTemplateExpression,
  ArrayLiteralExpression,
  ObjectLiteralExpression,
  PropertyAccessExpression,
  ElementAccessExpression,
  CallExpression,
  NewExpression,
  ImportCall,
  MetaProperty,
  NonNullExpression,
  ExpressionWithTypeArguments,
  FunctionExpression,
  ArrowFunction,
  PrefixUnaryExpression,
  PostfixUnaryExpression,
  TypeOfExpression,
  VoidExpression,
  DeleteExpression,
  AwaitExpression,
  YieldExpression,
  BinaryExpression,
  ConditionalExpression,
  AsExpression,
  SatisfiesExpression,
  JsxElement,
  JsxFragment
])

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

/**
 * One declaration in a variable statement, `name: T = value`, or `name!: T`
 * for a definitely assigned one.
 *
 * @since 0.0.0
 * @category statements
 */
export class VariableDeclaration extends Schema.TaggedClass<
  VariableDeclaration,
  { readonly VariableDeclaration: unique symbol }
>()("VariableDeclaration", {
  name: BindingName,
  isDefinite: flag,
  type: Schema.optionalKey(type),
  initializer: Schema.optionalKey(expression)
}) {}

/**
 * The keyword a variable is declared with.
 *
 * @since 0.0.0
 * @category statements
 */
export const VariableKind = Schema.Literals(["const", "let", "var", "using", "await using"])

/**
 * @since 0.0.0
 * @category statements
 */
export type VariableKind = typeof VariableKind.Type

/**
 * `const a = 1, b = 2`, as a statement or a `for` loop's initializer.
 *
 * @since 0.0.0
 * @category statements
 */
export class VariableDeclarationList extends Schema.TaggedClass<
  VariableDeclarationList,
  { readonly VariableDeclarationList: unique symbol }
>()("VariableDeclarationList", {
  kind: VariableKind,
  declarations: Schema.NonEmptyArray(VariableDeclaration)
}) {}

/**
 * A variable statement, `const a = 1;`, possibly exported or declared.
 *
 * @since 0.0.0
 * @category statements
 */
export class VariableStatement extends Schema.TaggedClass<
  VariableStatement,
  { readonly VariableStatement: unique symbol }
>()("VariableStatement", {
  modifiers,
  declarationList: VariableDeclarationList,
  ...Trivia.fields
}) {}

/**
 * An expression evaluated for its effect, `f();`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ExpressionStatement extends Schema.TaggedClass<
  ExpressionStatement,
  { readonly ExpressionStatement: unique symbol }
>()("ExpressionStatement", {
  expression
}) {}

/**
 * `if (condition) … else …`.
 *
 * @since 0.0.0
 * @category statements
 */
export class IfStatement extends Schema.TaggedClass<IfStatement, { readonly IfStatement: unique symbol }>()(
  "IfStatement",
  {
    expression,
    thenStatement: statement,
    elseStatement: Schema.optionalKey(statement)
  }
) {}

/**
 * `do … while (condition);`.
 *
 * @since 0.0.0
 * @category statements
 */
export class DoStatement extends Schema.TaggedClass<DoStatement, { readonly DoStatement: unique symbol }>()(
  "DoStatement",
  {
    statement,
    expression
  }
) {}

/**
 * `while (condition) …`.
 *
 * @since 0.0.0
 * @category statements
 */
export class WhileStatement extends Schema.TaggedClass<WhileStatement, { readonly WhileStatement: unique symbol }>()(
  "WhileStatement",
  {
    expression,
    statement
  }
) {}

const forInitializer = Schema.Union([VariableDeclarationList, expression])

/**
 * `for (initializer; condition; incrementor) …`, each part optional.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForStatement extends Schema.TaggedClass<ForStatement, { readonly ForStatement: unique symbol }>()(
  "ForStatement",
  {
    initializer: Schema.optionalKey(forInitializer),
    condition: Schema.optionalKey(expression),
    incrementor: Schema.optionalKey(expression),
    statement
  }
) {}

/**
 * `for (const key in object) …`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForInStatement extends Schema.TaggedClass<ForInStatement, { readonly ForInStatement: unique symbol }>()(
  "ForInStatement",
  {
    initializer: forInitializer,
    expression,
    statement
  }
) {}

/**
 * `for (const item of items) …`, or `for await (…)`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForOfStatement extends Schema.TaggedClass<ForOfStatement, { readonly ForOfStatement: unique symbol }>()(
  "ForOfStatement",
  {
    isAwait: flag,
    initializer: forInitializer,
    expression,
    statement
  }
) {}

/**
 * `continue;` or `continue label;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ContinueStatement extends Schema.TaggedClass<
  ContinueStatement,
  { readonly ContinueStatement: unique symbol }
>()("ContinueStatement", {
  label: Schema.optionalKey(Identifier.Binding)
}) {}

/**
 * `break;` or `break label;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class BreakStatement extends Schema.TaggedClass<BreakStatement, { readonly BreakStatement: unique symbol }>()(
  "BreakStatement",
  {
    label: Schema.optionalKey(Identifier.Binding)
  }
) {}

/**
 * `return;` or `return value;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ReturnStatement extends Schema.TaggedClass<ReturnStatement, { readonly ReturnStatement: unique symbol }>()(
  "ReturnStatement",
  {
    expression: Schema.optionalKey(expression)
  }
) {}

/**
 * `throw error;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ThrowStatement extends Schema.TaggedClass<ThrowStatement, { readonly ThrowStatement: unique symbol }>()(
  "ThrowStatement",
  {
    expression
  }
) {}

/**
 * `case value:` and the statements under it.
 *
 * @since 0.0.0
 * @category statements
 */
export class CaseClause extends Schema.TaggedClass<CaseClause, { readonly CaseClause: unique symbol }>()("CaseClause", {
  expression,
  statements: list(statement)
}) {}

/**
 * `default:` and the statements under it.
 *
 * @since 0.0.0
 * @category statements
 */
export class DefaultClause extends Schema.TaggedClass<DefaultClause, { readonly DefaultClause: unique symbol }>()(
  "DefaultClause",
  {
    statements: list(statement)
  }
) {}

/**
 * `switch (value) { case …: … default: … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class SwitchStatement extends Schema.TaggedClass<SwitchStatement, { readonly SwitchStatement: unique symbol }>()(
  "SwitchStatement",
  {
    expression,
    clauses: list(Schema.Union([CaseClause, DefaultClause]))
  }
) {}

/**
 * A labelled statement, `outer: for (…) …`.
 *
 * @since 0.0.0
 * @category statements
 */
export class LabeledStatement extends Schema.TaggedClass<
  LabeledStatement,
  { readonly LabeledStatement: unique symbol }
>()("LabeledStatement", {
  label: Identifier.Binding,
  statement
}) {}

/**
 * The binding a `catch` clause declares, `(error: unknown)`.
 *
 * @since 0.0.0
 * @category statements
 */
export class CatchClause extends Schema.TaggedClass<CatchClause, { readonly CatchClause: unique symbol }>()(
  "CatchClause",
  {
    variableDeclaration: Schema.optionalKey(BindingName),
    type: Schema.optionalKey(type),
    block: Block
  }
) {}

/**
 * `try { … } catch (e) { … } finally { … }`: a catch clause, a finally
 * block, or both.
 *
 * @since 0.0.0
 * @category statements
 */
export class TryStatement extends Schema.TaggedClass<TryStatement, { readonly TryStatement: unique symbol }>()(
  "TryStatement",
  Schema.Struct({
    tryBlock: Block,
    catchClause: Schema.optionalKey(CatchClause),
    finallyBlock: Schema.optionalKey(Block)
  }).check(
    Schema.makeFilter(
      (self) => self.catchClause !== undefined || self.finallyBlock !== undefined || "a try needs a catch or finally",
      {
        identifier: "TypeScriptTry",
        title: "TypeScript try statement",
        description: "a try statement with a catch clause or a finally block"
      }
    )
  )
) {}

/**
 * The empty statement, `;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class EmptyStatement extends Schema.TaggedClass<EmptyStatement, { readonly EmptyStatement: unique symbol }>()(
  "EmptyStatement",
  {}
) {}

/**
 * `debugger;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class DebuggerStatement extends Schema.TaggedClass<
  DebuggerStatement,
  { readonly DebuggerStatement: unique symbol }
>()("DebuggerStatement", {}) {}

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

const hasModifier = (node: { readonly modifiers: ReadonlyArray<Modifier> }, modifier: Modifier): boolean =>
  node.modifiers.includes(modifier)

const defaultExportName = <A extends { readonly modifiers: ReadonlyArray<Modifier>; readonly name?: unknown }>(
  kind: string
) =>
  Schema.makeFilter<A>(
    (self) =>
      self.name !== undefined || hasModifier(self, "default") || `only a default export ${kind} can be anonymous`,
    {
      identifier: `TypeScriptNamed${kind}`,
      title: `TypeScript named ${kind}`,
      description: `a ${kind} with a name, unless it is a default export`
    }
  )

/**
 * A function declaration, `function name(x: T): U { … }`, possibly async or
 * a generator. Without a body it is an overload signature or an ambient
 * (`declare`) function. Only a default export can leave out the name.
 *
 * @since 0.0.0
 * @category declarations
 */
export class FunctionDeclaration extends Schema.TaggedClass<
  FunctionDeclaration,
  { readonly FunctionDeclaration: unique symbol }
>()(
  "FunctionDeclaration",
  Schema.Struct({
    modifiers,
    isGenerator: flag,
    name: Schema.optionalKey(Identifier.Binding),
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    type: Schema.optionalKey(returnType),
    body: Schema.optionalKey(Block),
    ...Trivia.fields
  }).check(defaultExportName("function"))
) {}

/**
 * A field in a class, `name: T = value`, with its modifiers: `static`,
 * accessibility, `readonly`, `declare`, `abstract`, `override` or
 * `accessor`. `name!: T` marks it definitely assigned.
 *
 * @since 0.0.0
 * @category classes
 */
export class PropertyDeclaration extends Schema.TaggedClass<
  PropertyDeclaration,
  { readonly PropertyDeclaration: unique symbol }
>()("PropertyDeclaration", {
  decorators,
  modifiers,
  name: PropertyName,
  isOptional: flag,
  isDefinite: flag,
  type: Schema.optionalKey(type),
  initializer: Schema.optionalKey(expression),
  ...Trivia.fields
}) {}

/**
 * A constructor, `constructor(private readonly x: T) { … }`. Without a body
 * it is an overload signature.
 *
 * @since 0.0.0
 * @category classes
 */
export class ConstructorDeclaration extends Schema.TaggedClass<
  ConstructorDeclaration,
  { readonly ConstructorDeclaration: unique symbol }
>()("ConstructorDeclaration", {
  modifiers,
  parameters: list(Parameter),
  body: Schema.optionalKey(Block),
  ...Trivia.fields
}) {}

/**
 * A static initialization block, `static { … }`.
 *
 * @since 0.0.0
 * @category classes
 */
export class ClassStaticBlockDeclaration extends Schema.TaggedClass<
  ClassStaticBlockDeclaration,
  { readonly ClassStaticBlockDeclaration: unique symbol }
>()("ClassStaticBlockDeclaration", {
  body: Block,
  ...Trivia.fields
}) {}

/**
 * A member of a class body.
 *
 * @since 0.0.0
 * @category classes
 */
export const ClassElement = Schema.Union([
  PropertyDeclaration,
  MethodDeclaration,
  GetAccessorDeclaration,
  SetAccessorDeclaration,
  ConstructorDeclaration,
  IndexSignature,
  ClassStaticBlockDeclaration
])

/**
 * @since 0.0.0
 * @category classes
 */
export type ClassElement = typeof ClassElement.Type

/**
 * A class declaration, `class Name<T> extends Base implements I { … }`. The
 * superclass is any expression TypeScript accepts there (instantiate a
 * generic one with `ExpressionWithTypeArguments`); interfaces are type
 * references. Only a default export can leave out the name.
 *
 * @since 0.0.0
 * @category classes
 */
export class ClassDeclaration extends Schema.TaggedClass<
  ClassDeclaration,
  { readonly ClassDeclaration: unique symbol }
>()(
  "ClassDeclaration",
  Schema.Struct({
    decorators,
    modifiers,
    name: Schema.optionalKey(Identifier.Binding),
    typeParameters: list(TypeParameter),
    superclass: Schema.optionalKey(expression),
    implements: list(TypeReference),
    members: list(ClassElement),
    ...Trivia.fields
  }).check(defaultExportName("class"))
) {}

/**
 * An interface, `interface Name<T> extends A, B { … }`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class InterfaceDeclaration extends Schema.TaggedClass<
  InterfaceDeclaration,
  { readonly InterfaceDeclaration: unique symbol }
>()("InterfaceDeclaration", {
  modifiers,
  name: Identifier.Binding,
  typeParameters: list(TypeParameter),
  extends: list(TypeReference),
  members: list(TypeElement),
  ...Trivia.fields
}) {}

/**
 * A type alias, `type Name<T> = …`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class TypeAliasDeclaration extends Schema.TaggedClass<
  TypeAliasDeclaration,
  { readonly TypeAliasDeclaration: unique symbol }
>()("TypeAliasDeclaration", {
  modifiers,
  name: Identifier.Binding,
  typeParameters: list(TypeParameter),
  type,
  ...Trivia.fields
}) {}

/**
 * A member of an enum, `Name` or `Name = value`. A name that isn't an
 * identifier is a string literal.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumMember extends Schema.TaggedClass<EnumMember, { readonly EnumMember: unique symbol }>()("EnumMember", {
  name: Schema.Union([CoreIdentifier.Identifier, Literal.StringLiteral]),
  initializer: Schema.optionalKey(expression),
  ...Trivia.fields
}) {}

/**
 * An enum, `enum Name { … }`, or `const enum` with the `const` modifier.
 *
 * @since 0.0.0
 * @category declarations
 */
export class EnumDeclaration extends Schema.TaggedClass<EnumDeclaration, { readonly EnumDeclaration: unique symbol }>()(
  "EnumDeclaration",
  {
    modifiers,
    name: Identifier.Binding,
    members: list(EnumMember),
    ...Trivia.fields
  }
) {}

/**
 * A namespace or module: `namespace A.B { … }`, `declare module "name" { … }`
 * (or without a body, a shorthand ambient module), or `declare global { … }`
 * when the name is `"global"`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ModuleDeclaration extends Schema.TaggedClass<
  ModuleDeclaration,
  { readonly ModuleDeclaration: unique symbol }
>()("ModuleDeclaration", {
  modifiers,
  name: Schema.Union([EntityName, Literal.StringLiteral, Schema.Literal("global")]),
  body: Schema.optionalKey(Schema.Array(statement)),
  ...Trivia.fields
}) {}

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------

/**
 * A name an import or export uses for a module member: an identifier
 * (reserved words allowed) or a string, as in `export { a as "a-b" }`.
 *
 * @since 0.0.0
 * @category modules
 */
export const ModuleExportName = Schema.Union([CoreIdentifier.Identifier, Literal.StringLiteral])

/**
 * @since 0.0.0
 * @category modules
 */
export type ModuleExportName = typeof ModuleExportName.Type

/**
 * One import attribute, `type: "json"`.
 *
 * @since 0.0.0
 * @category modules
 */
export class ImportAttribute extends Schema.TaggedClass<ImportAttribute, { readonly ImportAttribute: unique symbol }>()(
  "ImportAttribute",
  {
    name: ModuleExportName,
    value: Literal.StringLiteral
  }
) {}

/**
 * `name` or `exported as name` in an import list, possibly `type`-only.
 *
 * @since 0.0.0
 * @category modules
 */
export class ImportSpecifier extends Schema.TaggedClass<ImportSpecifier, { readonly ImportSpecifier: unique symbol }>()(
  "ImportSpecifier",
  {
    isTypeOnly: flag,
    propertyName: Schema.optionalKey(ModuleExportName),
    name: Identifier.Binding
  }
) {}

/**
 * `{ a, b as c }` in an import.
 *
 * @since 0.0.0
 * @category modules
 */
export class NamedImports extends Schema.TaggedClass<NamedImports, { readonly NamedImports: unique symbol }>()(
  "NamedImports",
  {
    elements: list(ImportSpecifier)
  }
) {}

/**
 * `* as name` in an import.
 *
 * @since 0.0.0
 * @category modules
 */
export class NamespaceImport extends Schema.TaggedClass<NamespaceImport, { readonly NamespaceImport: unique symbol }>()(
  "NamespaceImport",
  {
    name: Identifier.Binding
  }
) {}

/**
 * An import: `import name, { a } from "m"`, `import * as m from "m"`,
 * `import type { T } from "m"`, or `import "m"` for its side effects alone,
 * with optional attributes, `with { type: "json" }`.
 *
 * @since 0.0.0
 * @category modules
 */
export class ImportDeclaration extends Schema.TaggedClass<
  ImportDeclaration,
  { readonly ImportDeclaration: unique symbol }
>()(
  "ImportDeclaration",
  Schema.Struct({
    isTypeOnly: flag,
    name: Schema.optionalKey(Identifier.Binding),
    namedBindings: Schema.optionalKey(Schema.Union([NamedImports, NamespaceImport])),
    moduleSpecifier: Literal.StringLiteral,
    attributes: list(ImportAttribute),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (self) =>
        !self.isTypeOnly ||
        (self.name === undefined) !== (self.namedBindings === undefined) ||
        "a type-only import has a default or named bindings, not both or neither",
      {
        identifier: "TypeScriptImportDeclaration",
        title: "TypeScript import declaration",
        description: "an import TypeScript accepts"
      }
    )
  )
) {}

/**
 * The right of an import alias: a module, `require("m")`, or a qualified
 * name, `A.B`.
 *
 * @since 0.0.0
 * @category modules
 */
export class ExternalModuleReference extends Schema.TaggedClass<
  ExternalModuleReference,
  { readonly ExternalModuleReference: unique symbol }
>()("ExternalModuleReference", {
  expression: Literal.StringLiteral
}) {}

/**
 * An import alias, `import name = require("m")` or `import name = A.B`.
 *
 * @since 0.0.0
 * @category modules
 */
export class ImportEqualsDeclaration extends Schema.TaggedClass<
  ImportEqualsDeclaration,
  { readonly ImportEqualsDeclaration: unique symbol }
>()("ImportEqualsDeclaration", {
  modifiers,
  isTypeOnly: flag,
  name: Identifier.Binding,
  moduleReference: Schema.Union([ExternalModuleReference, EntityName]),
  ...Trivia.fields
}) {}

/**
 * `name` or `local as exported` in an export list, possibly `type`-only.
 *
 * @since 0.0.0
 * @category modules
 */
export class ExportSpecifier extends Schema.TaggedClass<ExportSpecifier, { readonly ExportSpecifier: unique symbol }>()(
  "ExportSpecifier",
  {
    isTypeOnly: flag,
    propertyName: Schema.optionalKey(ModuleExportName),
    name: ModuleExportName
  }
) {}

/**
 * `{ a, b as c }` in an export.
 *
 * @since 0.0.0
 * @category modules
 */
export class NamedExports extends Schema.TaggedClass<NamedExports, { readonly NamedExports: unique symbol }>()(
  "NamedExports",
  {
    elements: list(ExportSpecifier)
  }
) {}

/**
 * `* as name` in a re-export.
 *
 * @since 0.0.0
 * @category modules
 */
export class NamespaceExport extends Schema.TaggedClass<NamespaceExport, { readonly NamespaceExport: unique symbol }>()(
  "NamespaceExport",
  {
    name: ModuleExportName
  }
) {}

/**
 * An export list or re-export: `export { a, b as c }`,
 * `export { a } from "m"`, `export * from "m"` (no clause) or
 * `export * as ns from "m"`. Only a re-export can leave out the clause.
 *
 * @since 0.0.0
 * @category modules
 */
export class ExportDeclaration extends Schema.TaggedClass<
  ExportDeclaration,
  { readonly ExportDeclaration: unique symbol }
>()(
  "ExportDeclaration",
  Schema.Struct({
    isTypeOnly: flag,
    exportClause: Schema.optionalKey(Schema.Union([NamedExports, NamespaceExport])),
    moduleSpecifier: Schema.optionalKey(Literal.StringLiteral),
    attributes: list(ImportAttribute),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (self) =>
        self.moduleSpecifier !== undefined ||
        (Predicate.isTagged(self.exportClause, "NamedExports") && Array.isReadonlyArrayEmpty(self.attributes)) ||
        "only a re-export can export a namespace or have attributes",
      {
        identifier: "TypeScriptExportDeclaration",
        title: "TypeScript export declaration",
        description: "an export TypeScript accepts"
      }
    )
  )
) {}

/**
 * `export default expression;`, or `export = expression;` for a CommonJS
 * module when `isExportEquals` is set.
 *
 * @since 0.0.0
 * @category modules
 */
export class ExportAssignment extends Schema.TaggedClass<
  ExportAssignment,
  { readonly ExportAssignment: unique symbol }
>()("ExportAssignment", {
  isExportEquals: flag,
  expression,
  ...Trivia.fields
}) {}

/**
 * A whole `.ts`, `.d.ts` or JavaScript file. Leading trivia is the file's
 * header comment, followed by a blank line.
 *
 * @since 0.0.0
 * @category files
 */
export class SourceFile extends Schema.TaggedClass<SourceFile, { readonly SourceFile: unique symbol }>()("SourceFile", {
  statements: Schema.Array(statement),
  ...Trivia.fields
}) {}

/**
 * Any statement, declarations and imports and exports included.
 *
 * @since 0.0.0
 * @category statements
 */
export type Statement =
  | Block
  | VariableStatement
  | ExpressionStatement
  | IfStatement
  | DoStatement
  | WhileStatement
  | ForStatement
  | ForInStatement
  | ForOfStatement
  | ContinueStatement
  | BreakStatement
  | ReturnStatement
  | ThrowStatement
  | SwitchStatement
  | LabeledStatement
  | TryStatement
  | EmptyStatement
  | DebuggerStatement
  | FunctionDeclaration
  | ClassDeclaration
  | InterfaceDeclaration
  | TypeAliasDeclaration
  | EnumDeclaration
  | ModuleDeclaration
  | ImportDeclaration
  | ImportEqualsDeclaration
  | ExportDeclaration
  | ExportAssignment

/**
 * @since 0.0.0
 * @category statements
 */
export const Statement: Schema.Schema<Statement> = Schema.Union([
  Block,
  VariableStatement,
  ExpressionStatement,
  IfStatement,
  DoStatement,
  WhileStatement,
  ForStatement,
  ForInStatement,
  ForOfStatement,
  ContinueStatement,
  BreakStatement,
  ReturnStatement,
  ThrowStatement,
  SwitchStatement,
  LabeledStatement,
  TryStatement,
  EmptyStatement,
  DebuggerStatement,
  FunctionDeclaration,
  ClassDeclaration,
  InterfaceDeclaration,
  TypeAliasDeclaration,
  EnumDeclaration,
  ModuleDeclaration,
  ImportDeclaration,
  ImportEqualsDeclaration,
  ExportDeclaration,
  ExportAssignment
])
