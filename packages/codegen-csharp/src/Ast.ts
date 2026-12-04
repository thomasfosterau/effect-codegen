/**
 * The C# syntax tree, following Roslyn's syntax API with node names
 * without the `Syntax` suffix. The nodes are mutually recursive (types hold
 * expressions, expressions hold types and statements), so they share this
 * module.
 *
 * @see https://learn.microsoft.com/dotnet/api/microsoft.codeanalysis.csharp.syntax
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"

// A list field that the constructor fills with `[]` when it's left out.
const list = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).pipe(Schema.withConstructorDefault(Effect.succeed([])))

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * A plain name: `x`, `List`, `@class`.
 *
 * @since 0.0.0
 * @category names
 */
export class IdentifierName extends Schema.TaggedClass<IdentifierName, { readonly IdentifierName: unique symbol }>()(
  "IdentifierName",
  {
    identifier: Identifier.Identifier
  }
) {}

/**
 * A name with type arguments: `List<int>`, `Dictionary<string, T>`. An
 * omitted argument, as in `typeof(Dictionary<,>)`, is an
 * {@link OmittedTypeArgument}; a name's arguments are all omitted or none
 * are.
 *
 * @since 0.0.0
 * @category names
 */
export class GenericName extends Schema.TaggedClass<GenericName, { readonly GenericName: unique symbol }>()(
  "GenericName",
  {
    identifier: Identifier.Identifier,
    typeArguments: Schema.NonEmptyArray(Schema.suspend((): Schema.Schema<TypeArgument> => TypeArgument)).check(
      Schema.makeFilter(
        (args: ReadonlyArray<TypeArgument>): true | string => {
          const omitted: number = Arr.filter(args, P.isTagged("OmittedTypeArgument")).length
          return omitted === 0 || omitted === args.length || "type arguments are all omitted or none are"
        },
        {
          identifier: "CSharpTypeArguments",
          title: "C# type arguments",
          description: "type arguments that are all omitted or none"
        }
      )
    )
  }
) {}

/**
 * A name that is one identifier, with or without type arguments.
 *
 * @since 0.0.0
 * @category names
 */
export const SimpleName: Schema.Schema<SimpleName> = Schema.Union([IdentifierName, GenericName])

/**
 * @since 0.0.0
 * @category names
 */
export type SimpleName = IdentifierName | GenericName

/**
 * A name qualified by `::`: `global::System`, or an extern alias's
 * `Lib::Type`. `alias` is `"global"` for the global namespace.
 *
 * @since 0.0.0
 * @category names
 */
export class AliasQualifiedName extends Schema.TaggedClass<
  AliasQualifiedName,
  { readonly AliasQualifiedName: unique symbol }
>()("AliasQualifiedName", {
  alias: Schema.Union([Schema.Literal("global"), Identifier.Identifier]),
  name: SimpleName
}) {}

/**
 * A dotted name: `System.Collections.Generic.List<T>`.
 *
 * @since 0.0.0
 * @category names
 */
export class QualifiedName extends Schema.TaggedClass<QualifiedName, { readonly QualifiedName: unique symbol }>()(
  "QualifiedName",
  {
    left: Schema.suspend((): Schema.Schema<Name> => Name),
    right: SimpleName
  }
) {}

/**
 * Any name, as a type or a namespace.
 *
 * @since 0.0.0
 * @category names
 */
export const Name: Schema.Schema<Name> = Schema.Union([IdentifierName, GenericName, AliasQualifiedName, QualifiedName])

/**
 * @since 0.0.0
 * @category names
 */
export type Name = IdentifierName | GenericName | AliasQualifiedName | QualifiedName

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * The keyword types, including `nint`, `nuint` and `dynamic`, which Roslyn
 * parses as names but are always written as keywords here: a name spelled
 * like one is escaped.
 *
 * @since 0.0.0
 * @category types
 */
export const PredefinedKeyword = Schema.Literals([
  "bool",
  "byte",
  "sbyte",
  "char",
  "short",
  "ushort",
  "int",
  "uint",
  "long",
  "ulong",
  "nint",
  "nuint",
  "float",
  "double",
  "decimal",
  "string",
  "object",
  "dynamic",
  "void"
])

/**
 * @since 0.0.0
 * @category types
 */
export type PredefinedKeyword = typeof PredefinedKeyword.Type

/**
 * A keyword type: `int`, `string`, `void`.
 *
 * @since 0.0.0
 * @category types
 */
export class PredefinedType extends Schema.TaggedClass<PredefinedType, { readonly PredefinedType: unique symbol }>()(
  "PredefinedType",
  {
    keyword: PredefinedKeyword
  }
) {}

/**
 * An array type. Each rank is a dimension count, so `[1, 2]` is `T[][,]`:
 * an array of two-dimensional arrays. An array of arrays can also be an
 * `ArrayType` holding another; it prints the same way.
 *
 * @since 0.0.0
 * @category types
 */
export class ArrayType extends Schema.TaggedClass<ArrayType, { readonly ArrayType: unique symbol }>()("ArrayType", {
  elementType: Schema.suspend((): Schema.Schema<Type> => Type),
  ranks: Schema.NonEmptyArray(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)))
}) {}

/**
 * A pointer type, `T*`, valid only in unsafe code.
 *
 * @since 0.0.0
 * @category types
 */
export class PointerType extends Schema.TaggedClass<PointerType, { readonly PointerType: unique symbol }>()(
  "PointerType",
  {
    elementType: Schema.suspend((): Schema.Schema<Type> => Type)
  }
) {}

/**
 * A nullable type, `T?`: a nullable value type, or a nullable reference
 * type in a nullable context. A nullable type, pointer or function pointer
 * can't be made nullable.
 *
 * @since 0.0.0
 * @category types
 */
export class NullableType extends Schema.TaggedClass<NullableType, { readonly NullableType: unique symbol }>()(
  "NullableType",
  {
    elementType: Schema.suspend((): Schema.Schema<Type> =>
      Type.check(
        Schema.makeFilter(
          (type: Type): true | string =>
            !(
              P.isTagged(type, "NullableType") ||
              P.isTagged(type, "PointerType") ||
              P.isTagged(type, "FunctionPointerType")
            ) || "a nullable, pointer or function pointer type can't be made nullable",
          {
            identifier: "CSharpNullableElement",
            title: "C# nullable element type",
            description: "a type that can be followed by ?"
          }
        )
      )
    )
  }
) {}

/**
 * One element of a {@link TupleType}, optionally named: `int Count`.
 *
 * @since 0.0.0
 * @category types
 */
export class TupleElement extends Schema.TaggedClass<TupleElement, { readonly TupleElement: unique symbol }>()(
  "TupleElement",
  {
    type: Schema.suspend((): Schema.Schema<Type> => Type),
    identifier: Schema.optionalKey(Identifier.Identifier)
  }
) {}

/**
 * A tuple type with at least two elements: `(int, string)`,
 * `(int Count, string Name)`.
 *
 * @since 0.0.0
 * @category types
 */
export class TupleType extends Schema.TaggedClass<TupleType, { readonly TupleType: unique symbol }>()("TupleType", {
  elements: Schema.Array(TupleElement).check(Schema.isMinLength(2))
}) {}

/**
 * How a function pointer's parameter or return value is passed.
 *
 * @since 0.0.0
 * @category types
 */
export const FunctionPointerRefKind = Schema.Literals(["none", "ref", "ref readonly", "in", "out"])

/**
 * @since 0.0.0
 * @category types
 */
export type FunctionPointerRefKind = typeof FunctionPointerRefKind.Type

/**
 * A function pointer's parameter or return type, with how it is passed.
 * A return type can't be `in` or `out`.
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionPointerParameter extends Schema.TaggedClass<
  FunctionPointerParameter,
  { readonly FunctionPointerParameter: unique symbol }
>()("FunctionPointerParameter", {
  refKind: FunctionPointerRefKind,
  type: Schema.suspend((): Schema.Schema<Type> => Type)
}) {}

/**
 * A function pointer type: `delegate*<int, void>`, or
 * `delegate* unmanaged[Cdecl]<int, int>`. The last parameter is the return
 * type. `unmanaged` names the calling conventions, which may be empty.
 *
 * @since 0.0.0
 * @category types
 */
export class FunctionPointerType extends Schema.TaggedClass<
  FunctionPointerType,
  { readonly FunctionPointerType: unique symbol }
>()(
  "FunctionPointerType",
  Schema.Struct({
    callingConvention: Schema.Literals(["default", "managed", "unmanaged"]),
    unmanagedConventions: list(Identifier.Identifier),
    parameters: Schema.NonEmptyArray(FunctionPointerParameter)
  }).check(
    Schema.makeFilter(
      (self) => {
        const returned = self.parameters[self.parameters.length - 1]
        return (
          returned === undefined ||
          (returned.refKind !== "in" && returned.refKind !== "out") ||
          "a function pointer's return type can't be in or out"
        )
      },
      {
        identifier: "CSharpFunctionPointerReturn",
        title: "C# function pointer return",
        description: "a return type passed by value, ref or ref readonly"
      }
    ),
    Schema.makeFilter(
      (self) =>
        self.callingConvention === "unmanaged" ||
        Arr.isReadonlyArrayEmpty(self.unmanagedConventions) ||
        "only an unmanaged function pointer names calling conventions",
      {
        identifier: "CSharpFunctionPointerConventions",
        title: "C# function pointer calling conventions",
        description: "calling conventions only on an unmanaged function pointer"
      }
    )
  )
) {}

/**
 * A `ref` type, `ref T` or `ref readonly T`, for a ref return or a ref
 * local.
 *
 * @since 0.0.0
 * @category types
 */
export class RefType extends Schema.TaggedClass<RefType, { readonly RefType: unique symbol }>()("RefType", {
  isReadOnly: Schema.Boolean,
  type: Schema.suspend((): Schema.Schema<Type> => Type)
}) {}

/**
 * `scoped` on a ref local or parameter's type: `scoped ref Span<int>`, or
 * `scoped Span<int>` for a ref struct.
 *
 * @since 0.0.0
 * @category types
 */
export class ScopedType extends Schema.TaggedClass<ScopedType, { readonly ScopedType: unique symbol }>()("ScopedType", {
  type: Schema.suspend((): Schema.Schema<Type> => Type)
}) {}

/**
 * Any C# type.
 *
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  IdentifierName,
  GenericName,
  AliasQualifiedName,
  QualifiedName,
  PredefinedType,
  ArrayType,
  PointerType,
  NullableType,
  TupleType,
  FunctionPointerType,
  RefType,
  ScopedType
])

/**
 * @since 0.0.0
 * @category types
 */
export type Type =
  | Name
  | PredefinedType
  | ArrayType
  | PointerType
  | NullableType
  | TupleType
  | FunctionPointerType
  | RefType
  | ScopedType

/**
 * The empty argument of an unbound generic name: each slot of
 * `Dictionary<,>`.
 *
 * @since 0.0.0
 * @category types
 */
export class OmittedTypeArgument extends Schema.TaggedClass<
  OmittedTypeArgument,
  { readonly OmittedTypeArgument: unique symbol }
>()("OmittedTypeArgument", {}) {}

/**
 * A generic name's argument: a type, or omitted.
 *
 * @since 0.0.0
 * @category types
 */
export const TypeArgument: Schema.Schema<TypeArgument> = Schema.Union([Type, OmittedTypeArgument])

/**
 * @since 0.0.0
 * @category types
 */
export type TypeArgument = Type | OmittedTypeArgument

// ---------------------------------------------------------------------------
// Type parameters
// ---------------------------------------------------------------------------

/**
 * A type parameter, with `in` or `out` variance on an interface or
 * delegate.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeParameter extends Schema.TaggedClass<TypeParameter, { readonly TypeParameter: unique symbol }>()(
  "TypeParameter",
  {
    variance: Schema.Literals(["none", "in", "out"]),
    identifier: Identifier.Identifier
  }
) {}

/**
 * `class` or `struct` as a constraint, `class?` when `isNullable`. A
 * `struct` constraint can't be nullable.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class ClassOrStructConstraint extends Schema.TaggedClass<
  ClassOrStructConstraint,
  { readonly ClassOrStructConstraint: unique symbol }
>()(
  "ClassOrStructConstraint",
  Schema.Struct({
    kind: Schema.Literals(["class", "struct"]),
    isNullable: Schema.Boolean
  }).check(
    Schema.makeFilter((self) => self.kind === "class" || !self.isNullable || "a struct constraint can't be nullable", {
      identifier: "CSharpClassOrStructConstraint",
      title: "C# class or struct constraint",
      description: "class, class? or struct"
    })
  )
) {}

/**
 * A keyword constraint: `notnull`, `unmanaged`, or `default` (on an
 * override, for an unconstrained type parameter).
 *
 * @since 0.0.0
 * @category type parameters
 */
export class KeywordConstraint extends Schema.TaggedClass<
  KeywordConstraint,
  { readonly KeywordConstraint: unique symbol }
>()("KeywordConstraint", {
  keyword: Schema.Literals(["notnull", "unmanaged", "default"])
}) {}

/**
 * A base class or interface the type argument must derive from.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeConstraint extends Schema.TaggedClass<TypeConstraint, { readonly TypeConstraint: unique symbol }>()(
  "TypeConstraint",
  {
    type: Type
  }
) {}

/**
 * `new()`: the type argument has a public parameterless constructor.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class ConstructorConstraint extends Schema.TaggedClass<
  ConstructorConstraint,
  { readonly ConstructorConstraint: unique symbol }
>()("ConstructorConstraint", {}) {}

/**
 * `allows ref struct`: the type argument may be a ref struct.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class AllowsRefStructConstraint extends Schema.TaggedClass<
  AllowsRefStructConstraint,
  { readonly AllowsRefStructConstraint: unique symbol }
>()("AllowsRefStructConstraint", {}) {}

/**
 * Any type parameter constraint. The printer writes them in the order C#
 * requires: `class`, `struct` or a keyword first, then types, `new()`, and
 * `allows ref struct` last.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const TypeParameterConstraint = Schema.Union([
  ClassOrStructConstraint,
  KeywordConstraint,
  TypeConstraint,
  ConstructorConstraint,
  AllowsRefStructConstraint
])

/**
 * @since 0.0.0
 * @category type parameters
 */
export type TypeParameterConstraint = typeof TypeParameterConstraint.Type

/**
 * A `where` clause: `where T : class, IComparable<T>, new()`.
 *
 * @since 0.0.0
 * @category type parameters
 */
export class TypeParameterConstraintClause extends Schema.TaggedClass<
  TypeParameterConstraintClause,
  { readonly TypeParameterConstraintClause: unique symbol }
>()("TypeParameterConstraintClause", {
  name: Identifier.Identifier,
  constraints: Schema.NonEmptyArray(TypeParameterConstraint)
}) {}
