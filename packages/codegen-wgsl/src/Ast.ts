/**
 * WGSL syntax: types, expressions and function-body statements, following the
 * W3C WGSL specification (https://www.w3.org/TR/WGSL/). Types and expressions
 * refer to each other (array counts, value constructors), so they share this
 * module.
 *
 * @since 0.0.0
 */
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Schema from "effect/Schema"
import { WgslIdentifier } from "./Identifier.ts"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * The scalar types WGSL can name. `f16` needs `enable f16;`.
 *
 * @since 0.0.0
 * @category types
 */
export const ScalarKind = Schema.Literals(["bool", "i32", "u32", "f32", "f16"])

/**
 * @since 0.0.0
 * @category types
 */
export type ScalarKind = typeof ScalarKind.Type

/**
 * The address spaces a variable or pointer can live in.
 *
 * @since 0.0.0
 * @category types
 */
export const AddressSpace = Schema.Literals(["function", "private", "workgroup", "uniform", "storage"])

/**
 * @since 0.0.0
 * @category types
 */
export type AddressSpace = typeof AddressSpace.Type

/**
 * @since 0.0.0
 * @category types
 */
export const AccessMode = Schema.Literals(["read", "write", "read_write"])

/**
 * @since 0.0.0
 * @category types
 */
export type AccessMode = typeof AccessMode.Type

/**
 * A texel format for storage textures: the core formats and those added by
 * the `texture_formats_tier1` language feature.
 *
 * @since 0.0.0
 * @category types
 */
export const TexelFormat = Schema.Literals([
  "rgba8unorm",
  "rgba8snorm",
  "rgba8uint",
  "rgba8sint",
  "rgba16uint",
  "rgba16sint",
  "rgba16float",
  "r32uint",
  "r32sint",
  "r32float",
  "rg32uint",
  "rg32sint",
  "rg32float",
  "rgba32uint",
  "rgba32sint",
  "rgba32float",
  "bgra8unorm",
  "r8unorm",
  "r8snorm",
  "r8uint",
  "r8sint",
  "rg8unorm",
  "rg8snorm",
  "rg8uint",
  "rg8sint",
  "r16unorm",
  "r16snorm",
  "r16uint",
  "r16sint",
  "r16float",
  "rg16unorm",
  "rg16snorm",
  "rg16uint",
  "rg16sint",
  "rg16float",
  "rgba16unorm",
  "rgba16snorm",
  "rgb10a2uint",
  "rgb10a2unorm",
  "rg11b10ufloat"
])

/**
 * @since 0.0.0
 * @category types
 */
export type TexelFormat = typeof TexelFormat.Type

const Size = Schema.Literals([2, 3, 4])
const SampledKind = Schema.Literals(["f32", "i32", "u32"])

/**
 * `bool`, `i32`, `u32`, `f32` or `f16`.
 *
 * @since 0.0.0
 * @category types
 */
export class Scalar extends Schema.TaggedClass<Scalar, { readonly Scalar: unique symbol }>()("Scalar", {
  kind: ScalarKind
}) {}

/**
 * `vecN<T>`.
 *
 * @since 0.0.0
 * @category types
 */
export class Vector extends Schema.TaggedClass<Vector, { readonly Vector: unique symbol }>()("Vector", {
  size: Size,
  component: ScalarKind
}) {}

/**
 * `matCxR<T>`: `columns` columns of `rows`-element float vectors.
 *
 * @since 0.0.0
 * @category types
 */
export class Matrix extends Schema.TaggedClass<Matrix, { readonly Matrix: unique symbol }>()("Matrix", {
  columns: Size,
  rows: Size,
  component: Schema.Literals(["f32", "f16"])
}) {}

/**
 * `atomic<T>`.
 *
 * @since 0.0.0
 * @category types
 */
export class Atomic extends Schema.TaggedClass<Atomic, { readonly Atomic: unique symbol }>()("Atomic", {
  component: Schema.Literals(["i32", "u32"])
}) {}

/**
 * `array<T, N>`, or the runtime-sized `array<T>` when `count` is absent. The
 * count is a const or override expression.
 *
 * @since 0.0.0
 * @category types
 */
export class ArrayType extends Schema.TaggedClass<ArrayType, { readonly ArrayType: unique symbol }>()("ArrayType", {
  element: Schema.suspend((): Schema.Schema<Type> => Type),
  count: Schema.optionalKey(Schema.suspend((): Schema.Schema<Expression> => Expression))
}) {}

/**
 * `ptr<AS, T>` or `ptr<storage, T, AM>`: only storage pointers take an access
 * mode.
 *
 * @since 0.0.0
 * @category types
 */
export class Pointer extends Schema.TaggedClass<Pointer, { readonly Pointer: unique symbol }>()(
  "Pointer",
  Schema.Struct({
    addressSpace: AddressSpace,
    store: Schema.suspend((): Schema.Schema<Type> => Type),
    access: Schema.optionalKey(AccessMode)
  }).check(
    Schema.makeFilter(
      (ptr) =>
        ptr.access === undefined || ptr.addressSpace === "storage" || "only storage pointers take an access mode",
      {
        identifier: "PointerAccess",
        title: "pointer access mode",
        description: "an access mode only on storage pointers"
      }
    )
  )
) {}

/**
 * `sampler`, or `sampler_comparison` when `comparison` is set.
 *
 * @since 0.0.0
 * @category types
 */
export class Sampler extends Schema.TaggedClass<Sampler, { readonly Sampler: unique symbol }>()("Sampler", {
  comparison: Schema.Boolean
}) {}

/**
 * `texture_1d<T>`, `texture_2d<T>`, … : a texture sampled as `f32`, `i32`
 * or `u32`.
 *
 * @since 0.0.0
 * @category types
 */
export class SampledTexture extends Schema.TaggedClass<SampledTexture, { readonly SampledTexture: unique symbol }>()(
  "SampledTexture",
  {
    dimension: Schema.Literals(["1d", "2d", "2d_array", "3d", "cube", "cube_array"]),
    sampled: SampledKind
  }
) {}

/**
 * `texture_multisampled_2d<T>`.
 *
 * @since 0.0.0
 * @category types
 */
export class MultisampledTexture extends Schema.TaggedClass<
  MultisampledTexture,
  { readonly MultisampledTexture: unique symbol }
>()("MultisampledTexture", {
  sampled: SampledKind
}) {}

/**
 * `texture_depth_2d`, `texture_depth_cube`, `texture_depth_multisampled_2d`, … .
 *
 * @since 0.0.0
 * @category types
 */
export class DepthTexture extends Schema.TaggedClass<DepthTexture, { readonly DepthTexture: unique symbol }>()(
  "DepthTexture",
  {
    dimension: Schema.Literals(["2d", "2d_array", "cube", "cube_array", "multisampled_2d"])
  }
) {}

/**
 * `texture_storage_2d<format, access>` and its other dimensions.
 *
 * @since 0.0.0
 * @category types
 */
export class StorageTexture extends Schema.TaggedClass<StorageTexture, { readonly StorageTexture: unique symbol }>()(
  "StorageTexture",
  {
    dimension: Schema.Literals(["1d", "2d", "2d_array", "3d"]),
    format: TexelFormat,
    access: AccessMode
  }
) {}

/**
 * `texture_external`.
 *
 * @since 0.0.0
 * @category types
 */
export class ExternalTexture extends Schema.TaggedClass<ExternalTexture, { readonly ExternalTexture: unique symbol }>()(
  "ExternalTexture",
  {}
) {}

/**
 * A type by name: a structure, an alias or a predeclared alias such as
 * `vec3f`.
 *
 * @since 0.0.0
 * @category types
 */
export class TypeName extends Schema.TaggedClass<TypeName, { readonly TypeName: unique symbol }>()("TypeName", {
  name: WgslIdentifier
}) {}

/**
 * Any WGSL type.
 *
 * @since 0.0.0
 * @category types
 */
export type Type =
  | Scalar
  | Vector
  | Matrix
  | Atomic
  | ArrayType
  | Pointer
  | Sampler
  | SampledTexture
  | MultisampledTexture
  | DepthTexture
  | StorageTexture
  | ExternalTexture
  | TypeName

/**
 * @since 0.0.0
 * @category types
 */
export const Type: Schema.Schema<Type> = Schema.Union([
  Scalar,
  Vector,
  Matrix,
  Atomic,
  ArrayType,
  Pointer,
  Sampler,
  SampledTexture,
  MultisampledTexture,
  DepthTexture,
  StorageTexture,
  ExternalTexture,
  TypeName
])

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

const i32Max = 2n ** 31n - 1n
const u32Max = 2n ** 32n - 1n
const i64Max = 2n ** 63n - 1n
const f32Max = 3.4028234663852886e38
const f16Max = 65504

const intInRange = ({
  suffix,
  value: { value }
}: {
  readonly value: Literal.IntegerLiteral
  readonly suffix?: "i" | "u"
}): true | string => {
  if (suffix === "u") {
    return (value >= 0n && value <= u32Max) || "a u32 literal must be between 0 and 2^32 - 1"
  }
  if (suffix === "i") {
    return (value >= -i32Max - 1n && value <= i32Max) || "an i32 literal must be between -2^31 and 2^31 - 1"
  }
  return (value >= -i64Max && value <= i64Max) || "an abstract integer literal must be between -(2^63 - 1) and 2^63 - 1"
}

/**
 * An integer literal: abstract, or `i32` / `u32` with an `i` / `u` suffix.
 * WGSL literals have no sign, so a negative value prints as a negation and
 * binds like one; `i32`'s minimum prints as `i32(-2147483648)`, since
 * `2147483648i` overflows.
 *
 * @since 0.0.0
 * @category expressions
 */
export class IntLiteral extends Schema.TaggedClass<IntLiteral, { readonly IntLiteral: unique symbol }>()(
  "IntLiteral",
  Schema.Struct({
    value: Literal.IntegerLiteral,
    suffix: Schema.optionalKey(Schema.Literals(["i", "u"]))
  }).check(
    Schema.makeFilter(intInRange, {
      identifier: "IntLiteralRange",
      title: "integer literal in range",
      description: "an integer literal within its type's range"
    })
  )
) {}

const floatInRange = ({
  suffix,
  value: { value }
}: {
  readonly value: Literal.FloatLiteral
  readonly suffix?: "f" | "h"
}): true | string => {
  if (suffix === "f") {
    return Math.abs(value) <= f32Max || "an f32 literal must be within f32's range"
  }
  if (suffix === "h") {
    return Math.abs(value) <= f16Max || "an f16 literal must be within f16's range"
  }
  return true
}

/**
 * A floating-point literal: abstract, or `f32` / `f16` with an `f` / `h`
 * suffix. A negative value prints as a negation.
 *
 * @since 0.0.0
 * @category expressions
 */
export class FloatLiteral extends Schema.TaggedClass<FloatLiteral, { readonly FloatLiteral: unique symbol }>()(
  "FloatLiteral",
  Schema.Struct({
    value: Literal.FloatLiteral,
    suffix: Schema.optionalKey(Schema.Literals(["f", "h"]))
  }).check(
    Schema.makeFilter(floatInRange, {
      identifier: "FloatLiteralRange",
      title: "float literal in range",
      description: "a float literal within its type's range"
    })
  )
) {}

/**
 * `true` or `false`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class BoolLiteral extends Schema.TaggedClass<BoolLiteral, { readonly BoolLiteral: unique symbol }>()(
  "BoolLiteral",
  {
    value: Literal.BooleanLiteral
  }
) {}

/**
 * A name in expression position: a variable, value, parameter or enumerant.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Ident extends Schema.TaggedClass<Ident, { readonly Ident: unique symbol }>()("Ident", {
  name: WgslIdentifier
}) {}

/**
 * A template argument: a type (`bitcast<u32>`) or an expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export type TemplateArg = Type | Expression

const TemplateArg: Schema.Schema<TemplateArg> = Schema.Union([
  Schema.suspend((): Schema.Schema<Type> => Type),
  Schema.suspend((): Schema.Schema<Expression> => Expression)
])

const Expressions = Schema.Array(Schema.suspend((): Schema.Schema<Expression> => Expression))

/**
 * A call to a function or built-in, `f(a, b)`, optionally with template
 * arguments, `bitcast<u32>(x)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Call extends Schema.TaggedClass<Call, { readonly Call: unique symbol }>()("Call", {
  callee: WgslIdentifier,
  templateArgs: Schema.optionalKey(Schema.NonEmptyArray(TemplateArg)),
  args: Expressions
}) {}

/**
 * A value constructor, `vec3<f32>(1.0, 2.0, 3.0)` or `array<i32, 2>(1, 2)`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Construct extends Schema.TaggedClass<Construct, { readonly Construct: unique symbol }>()("Construct", {
  type: Schema.suspend((): Schema.Schema<Type> => Type),
  args: Expressions
}) {}

/**
 * `base[index]`.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Index extends Schema.TaggedClass<Index, { readonly Index: unique symbol }>()("Index", {
  base: Schema.suspend((): Schema.Schema<Expression> => Expression),
  index: Schema.suspend((): Schema.Schema<Expression> => Expression)
}) {}

/**
 * `base.member`: a structure member or a vector swizzle.
 *
 * @since 0.0.0
 * @category expressions
 */
export class Member extends Schema.TaggedClass<Member, { readonly Member: unique symbol }>()("Member", {
  base: Schema.suspend((): Schema.Schema<Expression> => Expression),
  member: WgslIdentifier
}) {}

/**
 * WGSL's prefix operators: negation, logical not, bitwise not, dereference
 * and address-of.
 *
 * @since 0.0.0
 * @category expressions
 */
export const UnaryOperator = Schema.Literals(["-", "!", "~", "*", "&"])

/**
 * @since 0.0.0
 * @category expressions
 */
export type UnaryOperator = typeof UnaryOperator.Type

/**
 * @since 0.0.0
 * @category expressions
 */
export class Unary extends Schema.TaggedClass<Unary, { readonly Unary: unique symbol }>()("Unary", {
  op: UnaryOperator,
  operand: Schema.suspend((): Schema.Schema<Expression> => Expression)
}) {}

/**
 * WGSL's binary operators.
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
  "<",
  ">",
  "<=",
  ">=",
  "==",
  "!=",
  "&",
  "|",
  "^",
  "&&",
  "||"
])

/**
 * @since 0.0.0
 * @category expressions
 */
export type BinaryOperator = typeof BinaryOperator.Type

/**
 * A binary operation. The printer adds the parentheses WGSL's grammar
 * requires, including where it forbids mixing operators (`a & b | c`,
 * `a << b + c`, `a && b || c`).
 *
 * @since 0.0.0
 * @category expressions
 */
export class Binary extends Schema.TaggedClass<Binary, { readonly Binary: unique symbol }>()("Binary", {
  op: BinaryOperator,
  left: Schema.suspend((): Schema.Schema<Expression> => Expression),
  right: Schema.suspend((): Schema.Schema<Expression> => Expression)
}) {}

/**
 * Any WGSL expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export type Expression =
  | IntLiteral
  | FloatLiteral
  | BoolLiteral
  | Ident
  | Call
  | Construct
  | Index
  | Member
  | Unary
  | Binary

/**
 * @since 0.0.0
 * @category expressions
 */
export const Expression: Schema.Schema<Expression> = Schema.Union([
  IntLiteral,
  FloatLiteral,
  BoolLiteral,
  Ident,
  Call,
  Construct,
  Index,
  Member,
  Unary,
  Binary
])

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

const Body = Schema.Array(Schema.suspend((): Schema.Schema<Statement> => Statement))

/**
 * `let name: T = value;`, an immutable value.
 *
 * @since 0.0.0
 * @category statements
 */
export class Let extends Schema.TaggedClass<Let, { readonly Let: unique symbol }>()("Let", {
  name: WgslIdentifier,
  type: Schema.optionalKey(Schema.suspend((): Schema.Schema<Type> => Type)),
  value: Expression,
  ...Trivia.fields
}) {}

/**
 * `const name: T = value;`, a value fixed at shader creation.
 *
 * @since 0.0.0
 * @category statements
 */
export class Const extends Schema.TaggedClass<Const, { readonly Const: unique symbol }>()("Const", {
  name: WgslIdentifier,
  type: Schema.optionalKey(Schema.suspend((): Schema.Schema<Type> => Type)),
  value: Expression,
  ...Trivia.fields
}) {}

/**
 * `var name: T = value;`, a function-scope variable. It needs a type, an
 * initializer or both.
 *
 * @since 0.0.0
 * @category statements
 */
export class Var extends Schema.TaggedClass<Var, { readonly Var: unique symbol }>()(
  "Var",
  Schema.Struct({
    name: WgslIdentifier,
    type: Schema.optionalKey(Schema.suspend((): Schema.Schema<Type> => Type)),
    value: Schema.optionalKey(Expression),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (value) => value.type !== undefined || value.value !== undefined || "a var needs a type, an initializer or both",
      {
        identifier: "VarTypeOrValue",
        title: "typed or initialized var",
        description: "a var with a type, an initializer or both"
      }
    )
  )
) {}

/**
 * The assignment operators, plain and compound.
 *
 * @since 0.0.0
 * @category statements
 */
export const AssignOperator = Schema.Literals(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="])

/**
 * @since 0.0.0
 * @category statements
 */
export type AssignOperator = typeof AssignOperator.Type

/**
 * `target op value;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Assign extends Schema.TaggedClass<Assign, { readonly Assign: unique symbol }>()("Assign", {
  target: Expression,
  op: AssignOperator,
  value: Expression,
  ...Trivia.fields
}) {}

/**
 * `_ = value;`, evaluating `value` and discarding it.
 *
 * @since 0.0.0
 * @category statements
 */
export class PhonyAssign extends Schema.TaggedClass<PhonyAssign, { readonly PhonyAssign: unique symbol }>()(
  "PhonyAssign",
  {
    value: Expression,
    ...Trivia.fields
  }
) {}

/**
 * `target++;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Increment extends Schema.TaggedClass<Increment, { readonly Increment: unique symbol }>()("Increment", {
  target: Expression,
  ...Trivia.fields
}) {}

/**
 * `target--;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Decrement extends Schema.TaggedClass<Decrement, { readonly Decrement: unique symbol }>()("Decrement", {
  target: Expression,
  ...Trivia.fields
}) {}

/**
 * A call evaluated for its effect, `f(x);`.
 *
 * @since 0.0.0
 * @category statements
 */
export class CallStatement extends Schema.TaggedClass<CallStatement, { readonly CallStatement: unique symbol }>()(
  "CallStatement",
  {
    call: Call,
    ...Trivia.fields
  }
) {}

/**
 * A nested block, `{ ... }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Block extends Schema.TaggedClass<Block, { readonly Block: unique symbol }>()("Block", {
  body: Body,
  ...Trivia.fields
}) {}

/**
 * `if condition { ... }`, with an optional `else` block or `else if`.
 *
 * @since 0.0.0
 * @category statements
 */
export class If extends Schema.TaggedClass<If, { readonly If: unique symbol }>()("If", {
  condition: Expression,
  body: Body,
  else: Schema.optionalKey(
    Schema.Union([Schema.suspend((): Schema.Schema<If> => If), Schema.suspend((): Schema.Schema<Block> => Block)])
  ),
  ...Trivia.fields
}) {}

/**
 * The `default` selector of a switch clause.
 *
 * @since 0.0.0
 * @category statements
 */
export const Default = Schema.Literal("default")

/**
 * @since 0.0.0
 * @category statements
 */
export type Default = typeof Default.Type

/**
 * A switch clause: `case 1, 2 { ... }`, `default { ... }`, or both kinds of
 * selector at once, `case 1, default { ... }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class SwitchClause extends Schema.TaggedClass<SwitchClause, { readonly SwitchClause: unique symbol }>()(
  "SwitchClause",
  {
    selectors: Schema.NonEmptyArray(Schema.Union([Default, Expression])),
    body: Body,
    ...Trivia.fields
  }
) {}

/**
 * `switch selector { ... }`. Exactly one clause holds `default`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Switch extends Schema.TaggedClass<Switch, { readonly Switch: unique symbol }>()(
  "Switch",
  Schema.Struct({
    selector: Expression,
    clauses: Schema.NonEmptyArray(SwitchClause),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (state) =>
        Array.flatMap(state.clauses, (clause) => Array.filter(clause.selectors, (sel) => sel === "default")).length ===
          1 || "a switch needs exactly one default selector",
      { identifier: "SwitchDefault", title: "one default", description: "a switch with exactly one default selector" }
    )
  )
) {}

/**
 * A loop's `continuing { ... }` block, run at the end of each iteration and
 * optionally ending in `break if condition;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Continuing extends Schema.TaggedClass<Continuing, { readonly Continuing: unique symbol }>()("Continuing", {
  body: Body,
  breakIf: Schema.optionalKey(Expression),
  ...Trivia.fields
}) {}

/**
 * `loop { ... }`, with an optional `continuing` block.
 *
 * @since 0.0.0
 * @category statements
 */
export class Loop extends Schema.TaggedClass<Loop, { readonly Loop: unique symbol }>()("Loop", {
  body: Body,
  continuing: Schema.optionalKey(Continuing),
  ...Trivia.fields
}) {}

/**
 * A statement allowed as a `for` loop's initializer.
 *
 * @since 0.0.0
 * @category statements
 */
export type ForInit = Let | Const | Var | Assign | PhonyAssign | Increment | Decrement | CallStatement

/**
 * A statement allowed as a `for` loop's update.
 *
 * @since 0.0.0
 * @category statements
 */
export type ForUpdate = Assign | PhonyAssign | Increment | Decrement | CallStatement

/**
 * `for (init; condition; update) { ... }`; each part is optional. Comments on
 * the initializer or update aren't printed, since they sit inside the header.
 *
 * @since 0.0.0
 * @category statements
 */
export class For extends Schema.TaggedClass<For, { readonly For: unique symbol }>()("For", {
  init: Schema.optionalKey(Schema.Union([Let, Const, Var, Assign, PhonyAssign, Increment, Decrement, CallStatement])),
  condition: Schema.optionalKey(Expression),
  update: Schema.optionalKey(Schema.Union([Assign, PhonyAssign, Increment, Decrement, CallStatement])),
  body: Body,
  ...Trivia.fields
}) {}

/**
 * `while condition { ... }`.
 *
 * @since 0.0.0
 * @category statements
 */
export class While extends Schema.TaggedClass<While, { readonly While: unique symbol }>()("While", {
  condition: Expression,
  body: Body,
  ...Trivia.fields
}) {}

/**
 * `break;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Break extends Schema.TaggedClass<Break, { readonly Break: unique symbol }>()("Break", {
  ...Trivia.fields
}) {}

/**
 * `continue;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Continue extends Schema.TaggedClass<Continue, { readonly Continue: unique symbol }>()("Continue", {
  ...Trivia.fields
}) {}

/**
 * `return;` or `return value;`.
 *
 * @since 0.0.0
 * @category statements
 */
export class Return extends Schema.TaggedClass<Return, { readonly Return: unique symbol }>()("Return", {
  value: Schema.optionalKey(Expression),
  ...Trivia.fields
}) {}

/**
 * `discard;`, ending a fragment invocation without output.
 *
 * @since 0.0.0
 * @category statements
 */
export class Discard extends Schema.TaggedClass<Discard, { readonly Discard: unique symbol }>()("Discard", {
  ...Trivia.fields
}) {}

/**
 * `const_assert condition;`, checked when the shader is created. Allowed at
 * module scope too.
 *
 * @since 0.0.0
 * @category statements
 */
export class ConstAssert extends Schema.TaggedClass<ConstAssert, { readonly ConstAssert: unique symbol }>()(
  "ConstAssert",
  {
    condition: Expression,
    ...Trivia.fields
  }
) {}

/**
 * Any statement allowed in a function body.
 *
 * @since 0.0.0
 * @category statements
 */
export type Statement =
  | Let
  | Const
  | Var
  | Assign
  | PhonyAssign
  | Increment
  | Decrement
  | CallStatement
  | Block
  | If
  | Switch
  | Loop
  | For
  | While
  | Break
  | Continue
  | Return
  | Discard
  | ConstAssert

/**
 * @since 0.0.0
 * @category statements
 */
export const Statement: Schema.Schema<Statement> = Schema.Union([
  Let,
  Const,
  Var,
  Assign,
  PhonyAssign,
  Increment,
  Decrement,
  CallStatement,
  Block,
  If,
  Switch,
  Loop,
  For,
  While,
  Break,
  Continue,
  Return,
  Discard,
  ConstAssert
])
