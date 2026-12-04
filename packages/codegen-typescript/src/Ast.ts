/**
 * The TypeScript syntax tree, following the TypeScript compiler's own nodes
 * (`ts.SyntaxKind`, and the names `ts.factory` gives them) where practical.
 * The nodes are mutually recursive, so they share this module.
 *
 * @see https://github.com/microsoft/TypeScript/blob/main/src/compiler/types.ts
 * @since 0.0.0
 */
import * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Identifier from "./Identifier.ts"
import * as Literal from "./Literal.ts"

// A list field that the constructor fills with `[]` when it's left out.
const list = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).pipe(Schema.withConstructorDefault(Effect.succeed([])))

// A flag that the constructor sets to `false` when it's left out.
const flag = Schema.Boolean.pipe(Schema.withConstructorDefault(Effect.succeed(false)))

const type = Schema.suspend((): Schema.Schema<Type> => Type)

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
 * A property or member name in a type: an identifier (reserved words
 * allowed), a string or number literal, or a private name.
 *
 * @since 0.0.0
 * @category names
 */
export const PropertyName = Schema.Union([
  CoreIdentifier.Identifier,
  Literal.StringLiteral,
  Literal.NumericLiteral,
  Identifier.PrivateIdentifier
])

/**
 * @since 0.0.0
 * @category names
 */
export type PropertyName = typeof PropertyName.Type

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
 * A parameter of a function or signature type: `x: T`, `x?: T`,
 * `...rest: T[]`, or `this: T` to type the receiver.
 *
 * @since 0.0.0
 * @category parameters
 */
export class Parameter extends Schema.TaggedClass<Parameter, { readonly Parameter: unique symbol }>()("Parameter", {
  isRest: flag,
  name: Schema.Union([Identifier.Binding, Schema.Literal("this")]),
  isOptional: flag,
  type: Schema.optionalKey(type)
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
          const named = Arr.filter(elements, (element) => P.isTagged(element, "NamedTupleMember")).length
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
  type: Schema.optionalKey(type)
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
    type: Schema.optionalKey(returnType)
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
