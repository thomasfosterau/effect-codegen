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
import * as Literal from "./Literal.ts"

// A list field that the constructor fills with `[]` when it's left out.
const list = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).pipe(Schema.withConstructorDefault(Effect.succeed([])))

const TypeRef = Schema.suspend((): Schema.Schema<Type> => Type)
const ExpressionRef = Schema.suspend((): Schema.Schema<Expression> => Expression)
const StatementRef = Schema.suspend((): Schema.Schema<Statement> => Statement)
const PatternRef = Schema.suspend((): Schema.Schema<Pattern> => Pattern)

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
  elementType: TypeRef,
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
    elementType: TypeRef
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
    type: TypeRef,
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
  type: TypeRef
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
  type: TypeRef
}) {}

/**
 * `scoped` on a ref local or parameter's type: `scoped ref Span<int>`, or
 * `scoped Span<int>` for a ref struct.
 *
 * @since 0.0.0
 * @category types
 */
export class ScopedType extends Schema.TaggedClass<ScopedType, { readonly ScopedType: unique symbol }>()("ScopedType", {
  type: TypeRef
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

// ---------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------

/**
 * A parameter modifier. The printer writes them in the order C# accepts:
 * `scoped`, `this`, `params`, then `ref`, `readonly`, `in` or `out`.
 *
 * @since 0.0.0
 * @category parameters
 */
export const ParameterModifier = Schema.Literals(["scoped", "this", "params", "ref", "readonly", "in", "out"])

/**
 * @since 0.0.0
 * @category parameters
 */
export type ParameterModifier = typeof ParameterModifier.Type

/**
 * A parameter of a method, local function or lambda. A lambda's parameters
 * may leave out their types, all of them or none.
 *
 * @since 0.0.0
 * @category parameters
 */
export class Parameter extends Schema.TaggedClass<Parameter, { readonly Parameter: unique symbol }>()("Parameter", {
  modifiers: list(ParameterModifier),
  type: Schema.optionalKey(TypeRef),
  identifier: Identifier.Identifier,
  default: Schema.optionalKey(ExpressionRef)
}) {}

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

/**
 * A hole in an interpolated string: `{expression,alignment:format}`.
 * `format` can't hold braces, quotes or line breaks.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Interpolation extends Schema.TaggedClass<Interpolation, { readonly Interpolation: unique symbol }>()(
  "Interpolation",
  {
    expression: ExpressionRef,
    alignment: Schema.optionalKey(ExpressionRef),
    format: Schema.optionalKey(
      Schema.NonEmptyString.check(
        Schema.makeFilter(
          (format) => !/[{}"\r\n]/.test(format) || "a format can't hold braces, quotes or line breaks",
          {
            identifier: "CSharpInterpolationFormat",
            title: "C# interpolation format",
            description: "a format string with no braces, quotes or line breaks"
          }
        )
      )
    )
  }
) {}

/**
 * An interpolated string, `$"…{x}…"`. Its parts are text and
 * {@link Interpolation}s. Like a plain string's, `form` is a preference: a
 * verbatim or raw string falls back to a regular one when it can't hold the
 * text.
 *
 * @since 0.0.0
 * @category expressions
 */
export class InterpolatedString extends Schema.TaggedClass<
  InterpolatedString,
  { readonly InterpolatedString: unique symbol }
>()("InterpolatedString", {
  form: Literal.StringForm,
  contents: Schema.Array(Schema.Union([Schema.String, Interpolation]))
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
 * `base`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class BaseExpression extends Schema.TaggedClass<BaseExpression, { readonly BaseExpression: unique symbol }>()(
  "BaseExpression",
  {}
) {}

/**
 * Member access: `a.b`, null-conditional `a?.b`, or `p->b` through a
 * pointer.
 *
 * @since 0.0.0
 * @category expressions
 */
export class MemberAccess extends Schema.TaggedClass<MemberAccess, { readonly MemberAccess: unique symbol }>()(
  "MemberAccess",
  {
    expression: ExpressionRef,
    operator: Schema.Literals([".", "?.", "->"]),
    name: SimpleName
  }
) {}

/**
 * How an argument is passed.
 *
 * @since 0.0.0
 * @category expressions
 */
export const RefKind = Schema.Literals(["none", "ref", "out", "in", "ref readonly"])

/**
 * @since 0.0.0
 * @category expressions
 */
export type RefKind = typeof RefKind.Type

/**
 * An argument, optionally named and passed by reference: `count: 3`,
 * `ref x`, `out var y`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Argument extends Schema.TaggedClass<Argument, { readonly Argument: unique symbol }>()("Argument", {
  name: Schema.optionalKey(Identifier.Identifier),
  refKind: RefKind,
  expression: ExpressionRef
}) {}

/**
 * A call: `f(x)`, `list.Add(1)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Invocation extends Schema.TaggedClass<Invocation, { readonly Invocation: unique symbol }>()("Invocation", {
  expression: ExpressionRef,
  arguments: list(Argument)
}) {}

/**
 * Element access, `a[i]`, or null-conditional `a?[i]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ElementAccess extends Schema.TaggedClass<ElementAccess, { readonly ElementAccess: unique symbol }>()(
  "ElementAccess",
  {
    expression: ExpressionRef,
    isConditional: Schema.Boolean,
    arguments: Schema.NonEmptyArray(Argument)
  }
) {}

/**
 * A prefix operator: `-x`, `!x`, `++x`, `^x` (index from end), `&x`, `*p`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PrefixUnary extends Schema.TaggedClass<PrefixUnary, { readonly PrefixUnary: unique symbol }>()(
  "PrefixUnary",
  {
    operator: Schema.Literals(["+", "-", "!", "~", "++", "--", "^", "&", "*"]),
    operand: ExpressionRef
  }
) {}

/**
 * A postfix operator: `x++`, `x--`, or the null-forgiving `x!`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class PostfixUnary extends Schema.TaggedClass<PostfixUnary, { readonly PostfixUnary: unique symbol }>()(
  "PostfixUnary",
  {
    operator: Schema.Literals(["++", "--", "!"]),
    operand: ExpressionRef
  }
) {}

/**
 * A binary operator.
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
  "<<",
  ">>",
  ">>>",
  "<",
  ">",
  "<=",
  ">=",
  "==",
  "!=",
  "&",
  "^",
  "|",
  "&&",
  "||",
  "??"
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type BinaryOperator = typeof BinaryOperator.Type

/**
 * A binary operation: `a + b`, `a ?? b`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Binary extends Schema.TaggedClass<Binary, { readonly Binary: unique symbol }>()("Binary", {
  left: ExpressionRef,
  operator: BinaryOperator,
  right: ExpressionRef
}) {}

/**
 * An assignment operator.
 *
 * @since 0.0.0
 * @category expressions
 */
export const AssignmentOperator = Schema.Literals([
  "=",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
  "<<=",
  ">>=",
  ">>>=",
  "??="
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type AssignmentOperator = typeof AssignmentOperator.Type

/**
 * An assignment: `x = y`, `x += 1`, `x ??= y`, or `x = ref y`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Assignment extends Schema.TaggedClass<Assignment, { readonly Assignment: unique symbol }>()("Assignment", {
  left: ExpressionRef,
  operator: AssignmentOperator,
  right: ExpressionRef
}) {}

/**
 * `condition ? whenTrue : whenFalse`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Conditional extends Schema.TaggedClass<Conditional, { readonly Conditional: unique symbol }>()(
  "Conditional",
  {
    condition: ExpressionRef,
    whenTrue: ExpressionRef,
    whenFalse: ExpressionRef
  }
) {}

/**
 * A cast, `(T)x`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Cast extends Schema.TaggedClass<Cast, { readonly Cast: unique symbol }>()("Cast", {
  type: TypeRef,
  expression: ExpressionRef
}) {}

/**
 * `x as T`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class As extends Schema.TaggedClass<As, { readonly As: unique symbol }>()("As", {
  expression: ExpressionRef,
  type: TypeRef
}) {}

/**
 * `x is pattern`. A plain type test, `x is T`, is a {@link TypePattern}.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IsPattern extends Schema.TaggedClass<IsPattern, { readonly IsPattern: unique symbol }>()("IsPattern", {
  expression: ExpressionRef,
  pattern: PatternRef
}) {}

/**
 * A parenthesised expression the printer keeps even where precedence
 * doesn't need it.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Parenthesized extends Schema.TaggedClass<Parenthesized, { readonly Parenthesized: unique symbol }>()(
  "Parenthesized",
  {
    expression: ExpressionRef
  }
) {}

/**
 * A tuple, `(a, b)`, with optionally named elements: `(Count: 1, Name: "x")`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Tuple extends Schema.TaggedClass<Tuple, { readonly Tuple: unique symbol }>()("Tuple", {
  arguments: Schema.Array(Argument).check(Schema.isMinLength(2))
}) {}

/**
 * A modifier on a lambda or anonymous method.
 *
 * @since 0.0.0
 * @category expressions
 */
export const LambdaModifier = Schema.Literals(["async", "static"])

/**
 * @since 0.0.0
 * @category expressions
 */
export type LambdaModifier = typeof LambdaModifier.Type

/**
 * A lambda: `x => x + 1`, `(int a, int b) => a + b`,
 * `async () => { await Task.Yield(); }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Lambda extends Schema.TaggedClass<Lambda, { readonly Lambda: unique symbol }>()("Lambda", {
  modifiers: list(LambdaModifier),
  returnType: Schema.optionalKey(TypeRef),
  parameters: list(Parameter),
  body: Schema.Union([Schema.suspend((): Schema.Schema<Block> => Block), ExpressionRef])
}) {}

/**
 * An anonymous method: `delegate (int x) { return x; }`. With no parameter
 * list (`parameters` absent) it converts to any delegate type.
 *
 * @since 0.0.0
 * @category expressions
 */
export class AnonymousMethod extends Schema.TaggedClass<AnonymousMethod, { readonly AnonymousMethod: unique symbol }>()(
  "AnonymousMethod",
  {
    modifiers: list(LambdaModifier),
    parameters: Schema.optionalKey(Schema.Array(Parameter)),
    body: Schema.suspend((): Schema.Schema<Block> => Block)
  }
) {}

/**
 * An object or collection initializer's braces, `{ … }`. `object` holds
 * assignments (`Name = "x"`, `[key] = value`), `collection` holds elements,
 * where a dictionary-style element is a nested `complex` initializer
 * (`{ "a", 1 }`), and `array` holds an array's elements.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Initializer extends Schema.TaggedClass<Initializer, { readonly Initializer: unique symbol }>()(
  "Initializer",
  {
    kind: Schema.Literals(["object", "collection", "complex", "array"]),
    expressions: Schema.Array(ExpressionRef)
  }
) {}

/**
 * `new T(args) { … }`. With an initializer and no arguments the parentheses
 * are left out: `new T { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ObjectCreation extends Schema.TaggedClass<ObjectCreation, { readonly ObjectCreation: unique symbol }>()(
  "ObjectCreation",
  {
    type: TypeRef,
    arguments: list(Argument),
    initializer: Schema.optionalKey(Initializer)
  }
) {}

/**
 * Target-typed creation: `new()`, `new(1, 2) { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ImplicitObjectCreation extends Schema.TaggedClass<
  ImplicitObjectCreation,
  { readonly ImplicitObjectCreation: unique symbol }
>()("ImplicitObjectCreation", {
  arguments: list(Argument),
  initializer: Schema.optionalKey(Initializer)
}) {}

/**
 * Array creation: `new int[3]`, `new int[2, 3]`, `new int[] { 1, 2 }`,
 * `new int[3][]`. `sizes` fill the first rank, so there are as many as it
 * has dimensions, or none when an initializer gives the size.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ArrayCreation extends Schema.TaggedClass<ArrayCreation, { readonly ArrayCreation: unique symbol }>()(
  "ArrayCreation",
  Schema.Struct({
    type: ArrayType,
    sizes: list(ExpressionRef),
    initializer: Schema.optionalKey(Initializer)
  }).check(
    Schema.makeFilter(
      (self: { readonly type: ArrayType; readonly sizes: ReadonlyArray<Expression> }): true | string =>
        Arr.isReadonlyArrayEmpty(self.sizes) ||
        self.sizes.length === self.type.ranks[0] ||
        "an array creation sizes every dimension of its first rank, or none",
      {
        identifier: "CSharpArrayCreationSizes",
        title: "C# array creation sizes",
        description: "a size for each dimension of the first rank, or none"
      }
    )
  )
) {}

/**
 * Implicitly typed array creation: `new[] { 1, 2 }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ImplicitArrayCreation extends Schema.TaggedClass<
  ImplicitArrayCreation,
  { readonly ImplicitArrayCreation: unique symbol }
>()("ImplicitArrayCreation", {
  dimensions: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  initializer: Initializer
}) {}

/**
 * `..xs` in a collection expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Spread extends Schema.TaggedClass<Spread, { readonly Spread: unique symbol }>()("Spread", {
  expression: ExpressionRef
}) {}

/**
 * A collection expression: `[1, 2, ..rest]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class CollectionExpression extends Schema.TaggedClass<
  CollectionExpression,
  { readonly CollectionExpression: unique symbol }
>()("CollectionExpression", {
  elements: list(Schema.Union([ExpressionRef, Spread]))
}) {}

/**
 * `stackalloc T[n]`, or `stackalloc[] { … }` when `type` is absent.
 *
 * @since 0.0.0
 * @category expressions
 */
export class StackAlloc extends Schema.TaggedClass<StackAlloc, { readonly StackAlloc: unique symbol }>()("StackAlloc", {
  type: Schema.optionalKey(ArrayType),
  sizes: list(ExpressionRef),
  initializer: Schema.optionalKey(Initializer)
}) {}

/**
 * `typeof(T)`; an unbound generic name such as `List<>` is a
 * {@link GenericName} with omitted arguments.
 *
 * @since 0.0.0
 * @category expressions
 */
export class TypeOf extends Schema.TaggedClass<TypeOf, { readonly TypeOf: unique symbol }>()("TypeOf", {
  type: TypeRef
}) {}

/**
 * `sizeof(T)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SizeOf extends Schema.TaggedClass<SizeOf, { readonly SizeOf: unique symbol }>()("SizeOf", {
  type: TypeRef
}) {}

/**
 * `nameof(x)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class NameOf extends Schema.TaggedClass<NameOf, { readonly NameOf: unique symbol }>()("NameOf", {
  expression: ExpressionRef
}) {}

/**
 * `default(T)`, or the target-typed `default` literal when `type` is absent.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Default extends Schema.TaggedClass<Default, { readonly Default: unique symbol }>()("Default", {
  type: Schema.optionalKey(TypeRef)
}) {}

/**
 * `checked(x)` or `unchecked(x)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class CheckedExpression extends Schema.TaggedClass<
  CheckedExpression,
  { readonly CheckedExpression: unique symbol }
>()("CheckedExpression", {
  kind: Schema.Literals(["checked", "unchecked"]),
  expression: ExpressionRef
}) {}

/**
 * `await x`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Await extends Schema.TaggedClass<Await, { readonly Await: unique symbol }>()("Await", {
  expression: ExpressionRef
}) {}

/**
 * A throw expression, `throw e`, allowed as a branch of `?:`, the right of
 * `??`, and an expression body.
 *
 * @since 0.0.0
 * @category expressions
 */
export class ThrowExpression extends Schema.TaggedClass<ThrowExpression, { readonly ThrowExpression: unique symbol }>()(
  "ThrowExpression",
  {
    expression: ExpressionRef
  }
) {}

/**
 * `ref x`, for a ref return, a ref local's initializer or a ref assignment.
 *
 * @since 0.0.0
 * @category expressions
 */
export class RefExpression extends Schema.TaggedClass<RefExpression, { readonly RefExpression: unique symbol }>()(
  "RefExpression",
  {
    expression: ExpressionRef
  }
) {}

/**
 * A range, `a..b`, with either end optional.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Range extends Schema.TaggedClass<Range, { readonly Range: unique symbol }>()("Range", {
  start: Schema.optionalKey(ExpressionRef),
  end: Schema.optionalKey(ExpressionRef)
}) {}

/**
 * A nondestructive mutation: `point with { X = 1 }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class With extends Schema.TaggedClass<With, { readonly With: unique symbol }>()("With", {
  expression: ExpressionRef,
  initializer: Initializer
}) {}

/**
 * One arm of a {@link SwitchExpression}: `pattern when guard => result`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SwitchArm extends Schema.TaggedClass<SwitchArm, { readonly SwitchArm: unique symbol }>()("SwitchArm", {
  pattern: PatternRef,
  whenClause: Schema.optionalKey(ExpressionRef),
  expression: ExpressionRef
}) {}

/**
 * `x switch { … }`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class SwitchExpression extends Schema.TaggedClass<
  SwitchExpression,
  { readonly SwitchExpression: unique symbol }
>()("SwitchExpression", {
  expression: ExpressionRef,
  arms: Schema.Array(SwitchArm)
}) {}

/**
 * Where a declared variable's value goes: a name, a discard `_`, or a
 * deconstruction `(a, b)`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class ParenthesizedDesignation extends Schema.TaggedClass<
  ParenthesizedDesignation,
  { readonly ParenthesizedDesignation: unique symbol }
>()("ParenthesizedDesignation", {
  variables: Schema.Array(Schema.suspend((): Schema.Schema<Designation> => Designation))
}) {}

/**
 * A variable designation: a name, `"_"` for a discard, or a parenthesised
 * list.
 *
 * @since 0.0.0
 * @category patterns
 */
export const Designation: Schema.Schema<Designation> = Schema.Union([
  Identifier.Identifier,
  Schema.Literal("_"),
  ParenthesizedDesignation
])

/**
 * @since 0.0.0
 * @category patterns
 */
export type Designation = Identifier.Identifier | "_" | ParenthesizedDesignation

/**
 * A declaration in an expression: `out var x`, `out int y`,
 * `var (a, b) = pair`. `type` is `"var"` for an implicit type.
 *
 * @since 0.0.0
 * @category expressions
 */
export class DeclarationExpression extends Schema.TaggedClass<
  DeclarationExpression,
  { readonly DeclarationExpression: unique symbol }
>()("DeclarationExpression", {
  type: Schema.Union([Schema.Literal("var"), TypeRef]),
  designation: Designation
}) {}

/**
 * Any C# expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export const Expression: Schema.Schema<Expression> = Schema.Union([
  Literal.CharConstant,
  Literal.StringConstant,
  Literal.IntegerConstant,
  Literal.RealConstant,
  Literal.DecimalConstant,
  Literal.BooleanConstant,
  Literal.NullConstant,
  InterpolatedString,
  IdentifierName,
  GenericName,
  AliasQualifiedName,
  QualifiedName,
  PredefinedType,
  ThisExpression,
  BaseExpression,
  MemberAccess,
  Invocation,
  ElementAccess,
  PrefixUnary,
  PostfixUnary,
  Binary,
  Assignment,
  Conditional,
  Cast,
  As,
  IsPattern,
  Parenthesized,
  Tuple,
  Lambda,
  AnonymousMethod,
  Initializer,
  ObjectCreation,
  ImplicitObjectCreation,
  ArrayCreation,
  ImplicitArrayCreation,
  CollectionExpression,
  StackAlloc,
  TypeOf,
  SizeOf,
  NameOf,
  Default,
  CheckedExpression,
  Await,
  ThrowExpression,
  RefExpression,
  Range,
  With,
  SwitchExpression,
  DeclarationExpression
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type Expression =
  | Literal.Literal
  | InterpolatedString
  | Name
  | PredefinedType
  | ThisExpression
  | BaseExpression
  | MemberAccess
  | Invocation
  | ElementAccess
  | PrefixUnary
  | PostfixUnary
  | Binary
  | Assignment
  | Conditional
  | Cast
  | As
  | IsPattern
  | Parenthesized
  | Tuple
  | Lambda
  | AnonymousMethod
  | Initializer
  | ObjectCreation
  | ImplicitObjectCreation
  | ArrayCreation
  | ImplicitArrayCreation
  | CollectionExpression
  | StackAlloc
  | TypeOf
  | SizeOf
  | NameOf
  | Default
  | CheckedExpression
  | Await
  | ThrowExpression
  | RefExpression
  | Range
  | With
  | SwitchExpression
  | DeclarationExpression

// ---------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------

/**
 * The discard pattern, `_`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class DiscardPattern extends Schema.TaggedClass<DiscardPattern, { readonly DiscardPattern: unique symbol }>()(
  "DiscardPattern",
  {}
) {}

/**
 * A constant pattern: `null`, `0`, `"x"`, `Color.Red`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class ConstantPattern extends Schema.TaggedClass<ConstantPattern, { readonly ConstantPattern: unique symbol }>()(
  "ConstantPattern",
  {
    expression: ExpressionRef
  }
) {}

/**
 * A type pattern: `int`, `string`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class TypePattern extends Schema.TaggedClass<TypePattern, { readonly TypePattern: unique symbol }>()(
  "TypePattern",
  {
    type: TypeRef
  }
) {}

/**
 * A declaration pattern: `int n`, `string _`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class DeclarationPattern extends Schema.TaggedClass<
  DeclarationPattern,
  { readonly DeclarationPattern: unique symbol }
>()("DeclarationPattern", {
  type: TypeRef,
  designation: Designation
}) {}

/**
 * A `var` pattern: `var x`, `var (a, b)`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class VarPattern extends Schema.TaggedClass<VarPattern, { readonly VarPattern: unique symbol }>()("VarPattern", {
  designation: Designation
}) {}

/**
 * A relational pattern: `> 0`, `<= 100`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class RelationalPattern extends Schema.TaggedClass<
  RelationalPattern,
  { readonly RelationalPattern: unique symbol }
>()("RelationalPattern", {
  operator: Schema.Literals(["<", "<=", ">", ">="]),
  expression: ExpressionRef
}) {}

/**
 * `not p`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class NotPattern extends Schema.TaggedClass<NotPattern, { readonly NotPattern: unique symbol }>()("NotPattern", {
  pattern: PatternRef
}) {}

/**
 * `p and q` or `p or q`; `and` binds tighter.
 *
 * @since 0.0.0
 * @category patterns
 */
export class BinaryPattern extends Schema.TaggedClass<BinaryPattern, { readonly BinaryPattern: unique symbol }>()(
  "BinaryPattern",
  {
    left: PatternRef,
    operator: Schema.Literals(["and", "or"]),
    right: PatternRef
  }
) {}

/**
 * A parenthesised pattern the printer keeps.
 *
 * @since 0.0.0
 * @category patterns
 */
export class ParenthesizedPattern extends Schema.TaggedClass<
  ParenthesizedPattern,
  { readonly ParenthesizedPattern: unique symbol }
>()("ParenthesizedPattern", {
  pattern: PatternRef
}) {}

/**
 * One part of a positional or property pattern. A property subpattern names
 * the member it matches, extended with dots: `Address.City: "Paris"`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class Subpattern extends Schema.TaggedClass<Subpattern, { readonly Subpattern: unique symbol }>()("Subpattern", {
  name: Schema.optionalKey(Schema.NonEmptyArray(Identifier.Identifier)),
  pattern: PatternRef
}) {}

/**
 * A recursive pattern: `Point(0, var y)`, `{ Length: > 0 } s`,
 * `(int x, _)`. It needs a type, positional subpatterns or property
 * subpatterns.
 *
 * @since 0.0.0
 * @category patterns
 */
export class RecursivePattern extends Schema.TaggedClass<
  RecursivePattern,
  { readonly RecursivePattern: unique symbol }
>()("RecursivePattern", {
  type: Schema.optionalKey(TypeRef),
  positional: Schema.optionalKey(Schema.Array(Subpattern)),
  properties: Schema.optionalKey(Schema.Array(Subpattern)),
  designation: Schema.optionalKey(Designation)
}) {}

/**
 * `..` in a list pattern, optionally with a pattern for the slice.
 *
 * @since 0.0.0
 * @category patterns
 */
export class SlicePattern extends Schema.TaggedClass<SlicePattern, { readonly SlicePattern: unique symbol }>()(
  "SlicePattern",
  {
    pattern: Schema.optionalKey(PatternRef)
  }
) {}

/**
 * A list pattern: `[1, .., var last]`.
 *
 * @since 0.0.0
 * @category patterns
 */
export class ListPattern extends Schema.TaggedClass<ListPattern, { readonly ListPattern: unique symbol }>()(
  "ListPattern",
  {
    patterns: Schema.Array(PatternRef),
    designation: Schema.optionalKey(Designation)
  }
) {}

/**
 * Any C# pattern.
 *
 * @since 0.0.0
 * @category patterns
 */
export const Pattern: Schema.Schema<Pattern> = Schema.Union([
  DiscardPattern,
  ConstantPattern,
  TypePattern,
  DeclarationPattern,
  VarPattern,
  RelationalPattern,
  NotPattern,
  BinaryPattern,
  ParenthesizedPattern,
  RecursivePattern,
  SlicePattern,
  ListPattern
])

/**
 * @since 0.0.0
 * @category patterns
 */
export type Pattern =
  | DiscardPattern
  | ConstantPattern
  | TypePattern
  | DeclarationPattern
  | VarPattern
  | RelationalPattern
  | NotPattern
  | BinaryPattern
  | ParenthesizedPattern
  | RecursivePattern
  | SlicePattern
  | ListPattern

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

/**
 * A block, `{ … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Block extends Schema.TaggedClass<Block, { readonly Block: unique symbol }>()("Block", {
  statements: Schema.Array(StatementRef)
}) {}

/**
 * One variable in a declaration: `x`, `y = 1`.
 *
 * @since 0.0.0
 * @category statements
 */
export class VariableDeclarator extends Schema.TaggedClass<
  VariableDeclarator,
  { readonly VariableDeclarator: unique symbol }
>()("VariableDeclarator", {
  identifier: Identifier.Identifier,
  initializer: Schema.optionalKey(ExpressionRef)
}) {}

/**
 * A type and the variables declared with it: `int x = 1, y`. `type` is
 * `"var"` for an implicit type.
 *
 * @since 0.0.0
 * @category statements
 */
export class VariableDeclaration extends Schema.TaggedClass<
  VariableDeclaration,
  { readonly VariableDeclaration: unique symbol }
>()("VariableDeclaration", {
  type: Schema.Union([Schema.Literal("var"), TypeRef]),
  variables: Schema.NonEmptyArray(VariableDeclarator)
}) {}

/**
 * A local declaration: `var x = 1;`, `const int n = 3;`,
 * `using var file = Open();`, `await using var stream = …;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class LocalDeclaration extends Schema.TaggedClass<
  LocalDeclaration,
  { readonly LocalDeclaration: unique symbol }
>()("LocalDeclaration", {
  kind: Schema.Literals(["plain", "const", "using", "await using"]),
  declaration: VariableDeclaration
}) {}

/**
 * An expression used as a statement: `f();`, `x = 1;`, `i++;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class ExpressionStatement extends Schema.TaggedClass<
  ExpressionStatement,
  { readonly ExpressionStatement: unique symbol }
>()("ExpressionStatement", {
  expression: ExpressionRef
}) {}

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
 * `if (condition) statement else statement`. An `else` holding another
 * `if` prints as `else if`.
 *
 * @since 0.0.0
 * @category statements
 */
export class If extends Schema.TaggedClass<If, { readonly If: unique symbol }>()("If", {
  condition: ExpressionRef,
  statement: StatementRef,
  else: Schema.optionalKey(StatementRef)
}) {}

/**
 * A `switch` section's label: `case pattern when guard:` or `default:`
 * when `pattern` is absent.
 *
 * @since 0.0.0
 * @category statements
 */
export class SwitchLabel extends Schema.TaggedClass<SwitchLabel, { readonly SwitchLabel: unique symbol }>()(
  "SwitchLabel",
  {
    pattern: Schema.optionalKey(PatternRef),
    whenClause: Schema.optionalKey(ExpressionRef)
  }
) {}

/**
 * A `switch` section: its labels and statements, which must not fall
 * through to the next section.
 *
 * @since 0.0.0
 * @category statements
 */
export class SwitchSection extends Schema.TaggedClass<SwitchSection, { readonly SwitchSection: unique symbol }>()(
  "SwitchSection",
  {
    labels: Schema.NonEmptyArray(SwitchLabel),
    statements: Schema.NonEmptyArray(StatementRef)
  }
) {}

/**
 * A `switch` statement.
 *
 * @since 0.0.0
 * @category statements
 */
export class Switch extends Schema.TaggedClass<Switch, { readonly Switch: unique symbol }>()("Switch", {
  expression: ExpressionRef,
  sections: list(SwitchSection)
}) {}

/**
 * `while (condition) statement`.
 *
 * @since 0.0.0
 * @category statements
 */
export class While extends Schema.TaggedClass<While, { readonly While: unique symbol }>()("While", {
  condition: ExpressionRef,
  statement: StatementRef
}) {}

/**
 * `do statement while (condition);`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Do extends Schema.TaggedClass<Do, { readonly Do: unique symbol }>()("Do", {
  statement: StatementRef,
  condition: ExpressionRef
}) {}

/**
 * `for (initializer; condition; incrementors) statement`. The initializer
 * is a declaration or a list of expressions.
 *
 * @since 0.0.0
 * @category statements
 */
export class For extends Schema.TaggedClass<For, { readonly For: unique symbol }>()("For", {
  initializer: Schema.optionalKey(Schema.Union([VariableDeclaration, Schema.NonEmptyArray(ExpressionRef)])),
  condition: Schema.optionalKey(ExpressionRef),
  incrementors: list(ExpressionRef),
  statement: StatementRef
}) {}

/**
 * `foreach (var x in xs) statement`, `await foreach`, or a deconstruction
 * `foreach (var (k, v) in pairs)`. `type` is `"var"` for an implicit type.
 *
 * @since 0.0.0
 * @category statements
 */
export class ForEach extends Schema.TaggedClass<ForEach, { readonly ForEach: unique symbol }>()("ForEach", {
  isAwait: Schema.Boolean,
  type: Schema.Union([Schema.Literal("var"), TypeRef]),
  designation: Designation,
  expression: ExpressionRef,
  statement: StatementRef
}) {}

/**
 * `break;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Break extends Schema.TaggedClass<Break, { readonly Break: unique symbol }>()("Break", {}) {}

/**
 * `continue;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Continue extends Schema.TaggedClass<Continue, { readonly Continue: unique symbol }>()("Continue", {}) {}

/**
 * `return;` or `return x;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Return extends Schema.TaggedClass<Return, { readonly Return: unique symbol }>()("Return", {
  expression: Schema.optionalKey(ExpressionRef)
}) {}

/**
 * `throw x;`, or a rethrow, `throw;`, in a `catch`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Throw extends Schema.TaggedClass<Throw, { readonly Throw: unique symbol }>()("Throw", {
  expression: Schema.optionalKey(ExpressionRef)
}) {}

/**
 * `goto label;`, `goto case x;` or `goto default;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Goto extends Schema.TaggedClass<Goto, { readonly Goto: unique symbol }>()("Goto", {
  target: Schema.Union([Identifier.Identifier, Schema.Literal("default"), Schema.Struct({ case: ExpressionRef })])
}) {}

/**
 * `yield return x;` or `yield break;` when `expression` is absent.
 *
 * @since 0.0.0
 * @category statements
 */
export class Yield extends Schema.TaggedClass<Yield, { readonly Yield: unique symbol }>()("Yield", {
  expression: Schema.optionalKey(ExpressionRef)
}) {}

/**
 * A `catch` clause: `catch (IOException e) when (filter) { … }`. With no
 * type it catches everything.
 *
 * @since 0.0.0
 * @category statements
 */
export class Catch extends Schema.TaggedClass<Catch, { readonly Catch: unique symbol }>()("Catch", {
  type: Schema.optionalKey(TypeRef),
  identifier: Schema.optionalKey(Identifier.Identifier),
  filter: Schema.optionalKey(ExpressionRef),
  block: Block
}) {}

/**
 * `try { … } catch … finally { … }`, with at least one `catch` or a
 * `finally`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Try extends Schema.TaggedClass<Try, { readonly Try: unique symbol }>()(
  "Try",
  Schema.Struct({
    block: Block,
    catches: list(Catch),
    finally: Schema.optionalKey(Block)
  }).check(
    Schema.makeFilter(
      (self: { readonly catches: ReadonlyArray<Catch>; readonly finally?: Block }): true | string =>
        Arr.isReadonlyArrayNonEmpty(self.catches) ||
        self.finally !== undefined ||
        "a try statement needs a catch or a finally",
      {
        identifier: "CSharpTry",
        title: "C# try statement",
        description: "a try with a catch or a finally"
      }
    )
  )
) {}

/**
 * `using (resource) statement` or `await using`: the resource is a
 * declaration or an expression.
 *
 * @since 0.0.0
 * @category statements
 */
export class Using extends Schema.TaggedClass<Using, { readonly Using: unique symbol }>()("Using", {
  isAwait: Schema.Boolean,
  resource: Schema.Union([VariableDeclaration, ExpressionRef]),
  statement: StatementRef
}) {}

/**
 * `lock (x) statement`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Lock extends Schema.TaggedClass<Lock, { readonly Lock: unique symbol }>()("Lock", {
  expression: ExpressionRef,
  statement: StatementRef
}) {}

/**
 * `fixed (int* p = array) statement`, in unsafe code.
 *
 * @since 0.0.0
 * @category statements
 */
export class Fixed extends Schema.TaggedClass<Fixed, { readonly Fixed: unique symbol }>()("Fixed", {
  declaration: VariableDeclaration,
  statement: StatementRef
}) {}

/**
 * `checked { … }`, `unchecked { … }` or `unsafe { … }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class KeywordBlock extends Schema.TaggedClass<KeywordBlock, { readonly KeywordBlock: unique symbol }>()(
  "KeywordBlock",
  {
    keyword: Schema.Literals(["checked", "unchecked", "unsafe"]),
    block: Block
  }
) {}

/**
 * A labelled statement, `label: statement`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Labeled extends Schema.TaggedClass<Labeled, { readonly Labeled: unique symbol }>()("Labeled", {
  identifier: Identifier.Identifier,
  statement: StatementRef
}) {}

/**
 * A modifier on a local function.
 *
 * @since 0.0.0
 * @category statements
 */
export const LocalFunctionModifier = Schema.Literals(["static", "extern", "unsafe", "async"])

/**
 * @since 0.0.0
 * @category statements
 */
export type LocalFunctionModifier = typeof LocalFunctionModifier.Type

/**
 * A local function: a method declared inside a block, with a block or an
 * expression body.
 *
 * @since 0.0.0
 * @category statements
 */
export class LocalFunction extends Schema.TaggedClass<LocalFunction, { readonly LocalFunction: unique symbol }>()(
  "LocalFunction",
  {
    modifiers: list(LocalFunctionModifier),
    returnType: TypeRef,
    identifier: Identifier.Identifier,
    typeParameters: list(TypeParameter),
    parameters: list(Parameter),
    constraints: list(TypeParameterConstraintClause),
    body: Schema.Union([Block, ExpressionRef])
  }
) {}

/**
 * Any C# statement.
 *
 * @since 0.0.0
 * @category statements
 */
export const Statement: Schema.Schema<Statement> = Schema.Union([
  Block,
  LocalDeclaration,
  ExpressionStatement,
  EmptyStatement,
  If,
  Switch,
  While,
  Do,
  For,
  ForEach,
  Break,
  Continue,
  Return,
  Throw,
  Goto,
  Yield,
  Try,
  Using,
  Lock,
  Fixed,
  KeywordBlock,
  Labeled,
  LocalFunction
])

/**
 * @since 0.0.0
 * @category statements
 */
export type Statement =
  | Block
  | LocalDeclaration
  | ExpressionStatement
  | EmptyStatement
  | If
  | Switch
  | While
  | Do
  | For
  | ForEach
  | Break
  | Continue
  | Return
  | Throw
  | Goto
  | Yield
  | Try
  | Using
  | Lock
  | Fixed
  | KeywordBlock
  | Labeled
  | LocalFunction
