// The builder's core: WGSL types as values, typed expressions over the
// `Ast`, and module-scope declarations. Types and expressions refer to each
// other (constructors are expressions, swizzles make types), so they share
// this module.
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Array from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Equal from "effect/Equal"
import * as Match from "effect/Match"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Ast from "../../Ast.ts"
import type * as Declaration from "../../Declaration.ts"
import * as Identifier from "../../Identifier.ts"
import * as Printer from "../../Printer.ts"

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * A shader the builder can't make: an ill-typed expression, a statement in
 * the wrong place, or a module that doesn't link.
 */
export class BuilderError extends Schema.TaggedError<BuilderError, { readonly BuilderError: unique symbol }>()(
  "BuilderError",
  {
    where: Schema.String,
    reason: Schema.String
  }
) {
  override get message(): string {
    return `${this.where}: ${this.reason}`
  }
}

/**
 * Throws a `BuilderError`. Expressions are built outside any Effect, so
 * misuse found there throws; bodies turn it back into a failure.
 */
export const fail = (where: string, reason: string): never => {
  throw new BuilderError({ where, reason })
}

/** A checked WGSL identifier, or a `BuilderError` naming `where`. */
export const identifier = (text: string, where: string): CoreIdentifier.Identifier =>
  Result.getOrElse(Identifier.make(text), (error) => fail(where, error.message))

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ScalarKind = "f32" | "i32" | "u32" | "bool"
export type Width = 2 | 3 | 4

interface TypeBase {
  /** The type as a syntax node. */
  readonly ast: Ast.Type
  /** How WGSL spells it, for messages and type equality. */
  readonly wgsl: string
}

export interface ScalarT<S extends ScalarKind = ScalarKind> extends TypeBase {
  readonly kind: "scalar"
  readonly scalar: S
}

export interface VecT<S extends ScalarKind = ScalarKind, N extends Width = Width> extends TypeBase {
  readonly kind: "vec"
  readonly scalar: S
  readonly n: N
}

export interface MatT<N extends Width = Width> extends TypeBase {
  readonly kind: "mat"
  readonly n: N
}

export interface Fields {
  readonly [name: string]: WType
}

export interface StructT<F extends Fields = Fields> extends TypeBase {
  readonly kind: "struct"
  readonly name: string
  readonly fields: F
  readonly decl: Decl
}

export interface ArrayT<E extends WType = WType> extends TypeBase {
  readonly kind: "array"
  readonly element: E
  /** None for a runtime-sized array, the last member of a storage buffer. */
  readonly length: Option.Option<number>
}

export interface AtomicT<S extends "i32" | "u32" = "i32" | "u32"> extends TypeBase {
  readonly kind: "atomic"
  readonly scalar: S
}

export type WType = ScalarT | VecT | MatT | StructT | ArrayT | AtomicT

/** What a function returning nothing returns. */
export interface Nothing {
  readonly kind: "nothing"
}

export const nothing: Nothing = { kind: "nothing" }

export type F32 = ScalarT<"f32">
export type I32 = ScalarT<"i32">
export type U32 = ScalarT<"u32">
export type Bool = ScalarT<"bool">
export type FloatT = F32 | VecT<"f32">
export type IntT = I32 | U32 | VecT<"i32" | "u32">
export type NumericT = ScalarT<"f32" | "i32" | "u32"> | VecT<"f32" | "i32" | "u32">

const typeText = (ast: Ast.Type): string => CorePrinter.print(Printer.type(ast), { width: 1000 })

/** The scalar kind of a scalar, vector or matrix. */
export const scalarOf = (wType: WType): Option.Option<ScalarKind> =>
  wType.kind === "scalar" || wType.kind === "vec"
    ? Option.some(wType.scalar)
    : wType.kind === "mat"
      ? Option.some("f32")
      : Option.none()

/** Whether `t` is a scalar or vector of one of `kinds`. */
export const isOf = (wType: WType, kinds: ReadonlyArray<ScalarKind>): boolean =>
  (wType.kind === "scalar" || wType.kind === "vec") && kinds.includes(wType.scalar)

const componentsOf = (wType: WType): number =>
  wType.kind === "vec" ? wType.n : wType.kind === "scalar" ? 1 : Number.NaN

export const sameType = (left: WType, right: WType): boolean => left.wgsl === right.wgsl

/** Declarations a type needs: the structures inside it. */
export const declsOf = (wType: WType): ReadonlyArray<Decl> =>
  wType.kind === "struct" ? [wType.decl] : wType.kind === "array" ? declsOf(wType.element) : []

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

/** A resource bound to a group and binding slot. */
export interface BindingInfo {
  readonly group: number
  readonly binding: number
  readonly name: string
  readonly resource: "uniform" | "storage" | "read-only-storage"
  readonly type: WType
}

/** A compute entry point's name and workgroup size. */
export interface EntryInfo {
  readonly name: string
  readonly stage: "compute"
  readonly workgroupSize: readonly [number, number, number]
}

/**
 * Something at module scope: a structure, constant, override, function,
 * binding, variable or entry point. `build` gives its syntax and what it
 * refers to; linking runs it once per module.
 */
export interface Decl {
  readonly name: string
  readonly kind: "struct" | "const" | "override" | "fn" | "binding" | "var" | "entry"
  readonly build: Effect.Effect<Built, BuilderError>
  readonly binding?: BindingInfo
}

export interface Built {
  readonly declaration: Declaration.Declaration
  readonly refs: ReadonlyArray<Decl>
}

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

export interface ExprInfo {
  readonly type: WType
  readonly node: Ast.Expression
  /** The module-scope declarations it refers to. */
  readonly refs: ReadonlyArray<Decl>
  /** Can be assigned to: a `var`, a writable binding, or a part of one. */
  readonly lvalue: boolean
}

/** The declarations several expressions refer to. */
export const mergeRefs = (xs: ReadonlyArray<{ readonly refs: ReadonlyArray<Decl> }>): ReadonlyArray<Decl> =>
  Array.reduce(xs, Array.empty<Decl>(), (out, item) =>
    Array.isReadonlyArrayEmpty(item.refs) ? out : Array.union(out, item.refs)
  )

export type AnyExpr = Expr<any>

/** A number or boolean becomes a literal of the type it meets. */
export type Arg<T extends WType> = Expr<T> | number
export type BoolArg = Expr<Bool> | boolean

type ScalarOf<T> = T extends ScalarT<infer S> | VecT<infer S> ? S : never
type ElementOf<T> = ScalarT<ScalarOf<T>>
type Same<T extends WType> = Expr<T> | number
type BoolLike<T> = T extends VecT<ScalarKind, infer N> ? VecT<"bool", N> : Bool
type ShiftOf<T> = T extends VecT<ScalarKind, infer N> ? VecT<"u32", N> : U32

interface Arithmetic<T extends WType> {
  add(b: Same<T> | Expr<ElementOf<T>>): Expr<T>
  sub(b: Same<T> | Expr<ElementOf<T>>): Expr<T>
  mul(b: Same<T> | Expr<ElementOf<T>>): Expr<T>
  div(b: Same<T> | Expr<ElementOf<T>>): Expr<T>
  /** WGSL's `%`: truncated, taking the sign of the dividend. */
  rem(b: Same<T> | Expr<ElementOf<T>>): Expr<T>
  neg(): Expr<T>
  lt(b: Same<T>): Expr<BoolLike<T>>
  le(b: Same<T>): Expr<BoolLike<T>>
  gt(b: Same<T>): Expr<BoolLike<T>>
  ge(b: Same<T>): Expr<BoolLike<T>>
  eq(b: Same<T>): Expr<BoolLike<T>>
  ne(b: Same<T>): Expr<BoolLike<T>>
}

interface ScalarArithmetic<S extends "f32" | "i32" | "u32"> extends Arithmetic<ScalarT<S>> {
  add(b: Arg<ScalarT<S>>): Expr<ScalarT<S>>
  add<N extends Width>(b: Expr<VecT<S, N>>): Expr<VecT<S, N>>
  sub(b: Arg<ScalarT<S>>): Expr<ScalarT<S>>
  sub<N extends Width>(b: Expr<VecT<S, N>>): Expr<VecT<S, N>>
  mul(b: Arg<ScalarT<S>>): Expr<ScalarT<S>>
  mul<N extends Width>(b: Expr<VecT<S, N>>): Expr<VecT<S, N>>
  mul<N extends Width>(b: Expr<MatT<N>>): Expr<MatT<N>>
  div(b: Arg<ScalarT<S>>): Expr<ScalarT<S>>
  div<N extends Width>(b: Expr<VecT<S, N>>): Expr<VecT<S, N>>
}

interface Integer<T extends WType> {
  and(b: Same<T>): Expr<T>
  or(b: Same<T>): Expr<T>
  xor(b: Same<T>): Expr<T>
  /** `~x`. */
  complement(): Expr<T>
  shl(b: Arg<ShiftOf<T>>): Expr<T>
  shr(b: Arg<ShiftOf<T>>): Expr<T>
}

interface Logical {
  and(b: BoolArg): Expr<Bool>
  or(b: BoolArg): Expr<Bool>
  not(): Expr<Bool>
  eq(b: BoolArg): Expr<Bool>
  ne(b: BoolArg): Expr<Bool>
}

interface VecLogical<N extends Width> {
  /** Component-wise `&`. */
  and(b: Expr<VecT<"bool", N>>): Expr<VecT<"bool", N>>
  /** Component-wise `|`. */
  or(b: Expr<VecT<"bool", N>>): Expr<VecT<"bool", N>>
  not(): Expr<VecT<"bool", N>>
}

type C<S extends ScalarKind> = Expr<ScalarT<S>>
type V2<S extends ScalarKind> = Expr<VecT<S, 2>>
type V3<S extends ScalarKind> = Expr<VecT<S, 3>>

interface Swizzle2<S extends ScalarKind> {
  readonly x: C<S>
  readonly y: C<S>
  readonly r: C<S>
  readonly g: C<S>
  readonly xy: V2<S>
  readonly yx: V2<S>
  /** Any swizzle, such as `"zyx"` or `"xxy"`. */
  swizzle<P extends string>(pattern: P): Expr<SwizzleT<S, P>>
  /** Component `i`. */
  at(i: Arg<U32> | Expr<I32>): C<S>
}
interface Swizzle3<S extends ScalarKind> {
  readonly z: C<S>
  readonly b: C<S>
  readonly xz: V2<S>
  readonly yz: V2<S>
  readonly xyz: V3<S>
  readonly rgb: V3<S>
}
interface Swizzle4<S extends ScalarKind> {
  readonly w: C<S>
  readonly a: C<S>
  readonly zw: V2<S>
}

type LengthOf<P extends string, Acc extends Array<0> = []> = P extends `${string}${infer Rest}`
  ? LengthOf<Rest, [...Acc, 0]>
  : Acc["length"]
type SwizzleT<S extends ScalarKind, P extends string> =
  LengthOf<P> extends 1 ? ScalarT<S> : LengthOf<P> extends infer N extends Width ? VecT<S, N> : never

type VecOps<S extends ScalarKind, N extends Width> = Swizzle2<S> &
  (N extends 3 | 4 ? Swizzle3<S> : unknown) &
  (N extends 4 ? Swizzle4<S> : unknown) &
  (S extends "bool"
    ? VecLogical<N>
    : Arithmetic<VecT<S, N>> & (S extends "i32" | "u32" ? Integer<VecT<S, N>> : unknown))

interface MatOps<N extends Width> {
  mul(b: Expr<VecT<"f32", N>>): Expr<VecT<"f32", N>>
  mul(b: Expr<MatT<N>> | Expr<F32> | number): Expr<MatT<N>>
  add(b: Expr<MatT<N>>): Expr<MatT<N>>
  sub(b: Expr<MatT<N>>): Expr<MatT<N>>
  /** Column `i`. */
  at(i: Arg<U32> | Expr<I32>): Expr<VecT<"f32", N>>
}

interface StructOps<F extends Fields> {
  /** The structure's members as expressions. */
  readonly $: { readonly [K in keyof F]: Expr<F[K]> }
}

interface ArrayOps<E extends WType> {
  at(i: Arg<U32> | Expr<I32>): Expr<E>
}

/** The operations WGSL allows on a `T`. */
export type Ops<T extends WType> =
  T extends ScalarT<infer S>
    ? S extends "bool"
      ? Logical
      : S extends "f32" | "i32" | "u32"
        ? ScalarArithmetic<S> & (S extends "i32" | "u32" ? Integer<ScalarT<S>> : unknown)
        : never
    : T extends VecT<infer S, infer N>
      ? VecOps<S, N>
      : T extends MatT<infer N>
        ? MatOps<N>
        : T extends StructT<infer F>
          ? StructOps<F>
          : T extends ArrayT<infer E>
            ? ArrayOps<E>
            : unknown

/**
 * The plain type of `T`: the callable `vec3f` (a constructor as well as a
 * type) and the interface `VecT<"f32", 3>` give the same expressions.
 */
export type Plain<T extends WType> =
  T extends ScalarT<infer S>
    ? ScalarT<S>
    : T extends VecT<infer S, infer N>
      ? VecT<S, N>
      : T extends MatT<infer N>
        ? MatT<N>
        : T extends StructT<infer F>
          ? StructT<F>
          : T extends ArrayT<infer E>
            ? ArrayT<Plain<E>>
            : T extends AtomicT<infer S>
              ? AtomicT<S>
              : T

/** A typed WGSL expression. */
export type Expr<T extends WType> = ExprInfo & { readonly type: Plain<T> } & Ops<Plain<T>>

// ---------------------------------------------------------------------------
// Literals
// ---------------------------------------------------------------------------

const integerLiteral = (count: number, suffix: Option.Option<"i" | "u">) => {
  const value = new Literal.IntegerLiteral({ value: BigInt(count) })
  return Option.match(suffix, {
    onNone: () => new Ast.IntLiteral({ value }),
    onSome: (text) => new Ast.IntLiteral({ value, suffix: text })
  })
}

/** An integer literal without a suffix, for counts and attributes. */
export const abstractInt = (count: number): Ast.IntLiteral => integerLiteral(count, Option.none())

const numberLiteral = (count: number, scalarKind: ScalarKind, where: string): Ast.Expression => {
  if (scalarKind === "bool" || !Number.isFinite(count)) {
    return fail(where, `${count} is not a ${scalarKind}`)
  }
  if (scalarKind === "f32") {
    return new Ast.FloatLiteral({ value: new Literal.FloatLiteral({ value: count }) })
  }
  return Number.isInteger(count) && (scalarKind === "i32" || count >= 0)
    ? integerLiteral(count, Option.some(scalarKind === "u32" ? "u" : "i"))
    : fail(where, `${count} is not a ${scalarKind}`)
}

const scalarLiteral = (item: number | boolean, scalarKind: ScalarKind, where: string): Ast.Expression =>
  Predicate.isBoolean(item)
    ? scalarKind === "bool"
      ? new Ast.BoolLiteral({ value: new Literal.BooleanLiteral({ value: item }) })
      : fail(where, `${item} is not a ${scalarKind}`)
    : numberLiteral(item, scalarKind, where)

/** `x` as an expression of type `t`: a number or boolean becomes a literal, splatted for a vector. */
export const lift = (item: ExprInfo | number | boolean, wType: WType, where = "literal"): ExprInfo => {
  if (Predicate.isNumber(item) || Predicate.isBoolean(item)) {
    return wType.kind === "scalar"
      ? make(scalarLiteral(item, wType.scalar, where), wType)
      : wType.kind === "vec"
        ? make(new Ast.Construct({ type: wType.ast, args: [scalarLiteral(item, wType.scalar, where)] }), wType)
        : fail(where, `${String(item)} can't be a ${wType.wgsl}`)
  }
  return item
}

// ---------------------------------------------------------------------------
// Operators
// ---------------------------------------------------------------------------

export type ArithmeticOp = "+" | "-" | "*" | "/" | "%"
export type BitwiseOp = "&" | "|" | "^"
export type ShiftOp = "<<" | ">>"
type ComparisonOp = "<" | "<=" | ">" | ">=" | "==" | "!="

const binary = (op: Ast.BinaryOperator, firstExprInfo: ExprInfo, secondExprInfo: ExprInfo, wType: WType): AnyExpr =>
  make(
    new Ast.Binary({ op, left: firstExprInfo.node, right: secondExprInfo.node }),
    wType,
    mergeRefs([firstExprInfo, secondExprInfo])
  )

const unary = (op: Ast.UnaryOperator, exprInfo: ExprInfo, wType: WType): AnyExpr =>
  make(new Ast.Unary({ op, operand: exprInfo.node }), wType, exprInfo.refs)

// Matrices add and subtract matrices of their size, and multiply by
// matrices, vectors of their size and scalars.
const matrixWith = (op: ArithmeticOp, matT: MatT, other: WType): Option.Option<WType> =>
  other.kind === "mat"
    ? Option.liftPredicate(matT, () => other.n === matT.n && op !== "/" && op !== "%")
    : op !== "*"
      ? Option.none()
      : other.kind === "scalar"
        ? Option.some(matT)
        : Option.liftPredicate(other, (value) => value.kind === "vec" && value.n === matT.n)

const matrixProduct = (op: ArithmeticOp, firstWType: WType, secondWType: WType): Option.Option<WType> =>
  firstWType.kind === "mat"
    ? matrixWith(op, firstWType, secondWType)
    : secondWType.kind === "mat"
      ? matrixWith(op, secondWType, firstWType)
      : Option.none()

const arithmeticType = (op: ArithmeticOp, firstWType: WType, secondWType: WType): Option.Option<WType> => {
  if (!Equal.equals(scalarOf(firstWType), scalarOf(secondWType))) {
    return Option.none()
  }
  if (firstWType.kind === "mat" || secondWType.kind === "mat") {
    return matrixProduct(op, firstWType, secondWType)
  }
  if (sameType(firstWType, secondWType)) {
    return Option.some(firstWType)
  }
  return firstWType.kind === "vec" && secondWType.kind === "scalar"
    ? Option.some(firstWType)
    : firstWType.kind === "scalar" && secondWType.kind === "vec"
      ? Option.some(secondWType)
      : Option.none()
}

/** `a op b` for `+ - * / %`. A number meets a vector or matrix as a scalar: WGSL scales by one. */
export const arithmetic = (op: ArithmeticOp, exprInfo: ExprInfo, other: ExprInfo | number): AnyExpr => {
  const where = `${exprInfo.type.wgsl} ${op}`
  if (!isOf(exprInfo.type, ["f32", "i32", "u32"]) && exprInfo.type.kind !== "mat") {
    return fail(where, `no ${op} on ${exprInfo.type.wgsl}`)
  }
  const element =
    exprInfo.type.kind === "scalar"
      ? exprInfo.type
      : scalar(Option.getOrElse(scalarOf(exprInfo.type), () => "f32" as const))
  const liftResult = lift(other, element, where)
  return Option.match(arithmeticType(op, exprInfo.type, liftResult.type), {
    onNone: () => fail(where, `can't ${op} a ${exprInfo.type.wgsl} and a ${liftResult.type.wgsl}`),
    onSome: (wType) => binary(op, exprInfo, liftResult, wType)
  })
}

// The right operand lifted to the left's type, which it must then have.
const sameTypeOperand = (op: string, exprInfo: ExprInfo, other: ExprInfo | number | boolean, verb: string) => {
  const type = exprInfo.type
  const where = `${type.wgsl} ${op}`
  const liftResult = lift(other, type, where)
  return sameType(type, liftResult.type)
    ? { t: type, where, b: liftResult }
    : fail(where, `can't ${verb} a ${type.wgsl} and a ${liftResult.type.wgsl}`)
}

const comparison = (op: ComparisonOp, exprInfo: ExprInfo, other: ExprInfo | number | boolean): AnyExpr => {
  const { t: wType, where, b: value } = sameTypeOperand(op, exprInfo, other, "compare")
  if (wType.kind !== "scalar" && wType.kind !== "vec") {
    return fail(where, `can't compare a ${wType.wgsl} and a ${value.type.wgsl}`)
  }
  if (wType.scalar === "bool" && op !== "==" && op !== "!=") {
    return fail(where, `no ${op} on ${wType.wgsl}`)
  }
  return binary(op, exprInfo, value, wType.kind === "vec" ? vecOf("bool", wType.n) : bool)
}

/** `a op b` for `& | ^`; on scalar bools, `&` and `|` are `&&` and `||`. */
export const bitwise = (op: BitwiseOp, exprInfo: ExprInfo, other: ExprInfo | number | boolean): AnyExpr => {
  const { t: wType, where, b: value } = sameTypeOperand(op, exprInfo, other, op)
  if (wType.kind === "scalar" && wType.scalar === "bool" && op !== "^") {
    return binary(op === "&" ? "&&" : "||", exprInfo, value, wType)
  }
  const allowed = isOf(wType, ["i32", "u32"]) || (isOf(wType, ["bool"]) && op !== "^")
  return allowed ? binary(op, exprInfo, value, wType) : fail(where, `no ${op} on ${wType.wgsl}`)
}

/** `a << b` or `a >> b`, shifting by a `u32` (or a `u32` vector for a vector). */
export const shift = (op: ShiftOp, exprInfo: ExprInfo, other: ExprInfo | number): AnyExpr => {
  const type = exprInfo.type
  const where = `${type.wgsl} ${op}`
  if (!isOf(type, ["i32", "u32"])) {
    return fail(where, `no ${op} on ${type.wgsl}`)
  }
  const by = type.kind === "vec" ? vecOf("u32", type.n) : u32
  const liftResult = lift(other, by, where)
  return sameType(liftResult.type, by)
    ? binary(op, exprInfo, liftResult, type)
    : fail(where, `shifts by a ${by.wgsl}, not a ${liftResult.type.wgsl}`)
}

const swizzleSets = ["xyzw", "rgba"] as const

const isSwizzle = (pattern: string, count: number): boolean =>
  Array.some(swizzleSets, (set) => new RegExp(`^[${set.slice(0, count)}]{1,4}$`).test(pattern))

const elementType = (wType: WType, where: string): WType =>
  Match.value(wType).pipe(
    Match.discriminators("kind")({
      array: (arrayT): WType => arrayT.element,
      mat: (matT): WType => vecOf("f32", matT.n),
      vec: (vecT): WType => scalar(vecT.scalar)
    }),
    Match.orElse((other) => fail(where, `can't index a ${other.wgsl}`))
  )

const index = (exprInfo: ExprInfo, item: ExprInfo | number): AnyExpr => {
  const type = exprInfo.type
  const where = `${type.wgsl}.at`
  const at = lift(item, u32, where)
  if (!(at.type.kind === "scalar" && isOf(at.type, ["u32", "i32"]))) {
    return fail(where, `indexes with a u32 or i32, not a ${at.type.wgsl}`)
  }
  const outOfBounds =
    Predicate.isNumber(item) &&
    type.kind === "array" &&
    Option.exists(type.length, (length) => item < 0 || item >= length)
  return outOfBounds
    ? fail(where, `index ${String(item)} is out of bounds`)
    : make(
        new Ast.Index({ base: exprInfo.node, index: at.node }),
        elementType(type, where),
        mergeRefs([exprInfo, at]),
        exprInfo.lvalue
      )
}

const swizzle = (exprInfo: ExprInfo, pattern: string): AnyExpr => {
  const wType = exprInfo.type
  const where = `${wType.wgsl}.${pattern}`
  if (wType.kind !== "vec" || !isSwizzle(pattern, wType.n)) {
    return fail(where, `no swizzle .${pattern} on ${wType.wgsl}`)
  }
  const type = pattern.length === 1 ? scalar(wType.scalar) : vecOf(wType.scalar, pattern.length as Width)
  // Only a single component can be assigned to: WGSL has no swizzle assignment.
  return make(
    new Ast.Member({ base: exprInfo.node, member: identifier(pattern, where) }),
    type,
    exprInfo.refs,
    exprInfo.lvalue && pattern.length === 1
  )
}

const members = (exprInfo: ExprInfo): Record<string, AnyExpr> => {
  const wType = exprInfo.type
  return wType.kind === "struct"
    ? Record.map(wType.fields, (type, key) =>
        make(
          new Ast.Member({ base: exprInfo.node, member: identifier(key, `${wType.name}.${key}`) }),
          type,
          exprInfo.refs,
          exprInfo.lvalue
        )
      )
    : fail(`${wType.wgsl}.$`, `${wType.wgsl} has no members`)
}

// ---------------------------------------------------------------------------
// Expression values
// ---------------------------------------------------------------------------

// One class serves every type: `Expr<T>` exposes only the methods WGSL
// allows on `T`, and each method checks its operands at runtime too.
class ExprImpl implements ExprInfo {
  readonly node: Ast.Expression
  readonly type: WType
  readonly refs: ReadonlyArray<Decl>
  readonly lvalue: boolean

  constructor(node: Ast.Expression, type: WType, refs: ReadonlyArray<Decl>, lvalue: boolean) {
    this.node = node
    this.type = type
    this.refs = refs
    this.lvalue = lvalue
  }

  add(other: ExprInfo | number) {
    return arithmetic("+", this, other)
  }
  sub(other: ExprInfo | number) {
    return arithmetic("-", this, other)
  }
  mul(other: ExprInfo | number) {
    return arithmetic("*", this, other)
  }
  div(other: ExprInfo | number) {
    return arithmetic("/", this, other)
  }
  rem(other: ExprInfo | number) {
    return arithmetic("%", this, other)
  }
  neg() {
    return isOf(this.type, ["f32", "i32"])
      ? unary("-", this, this.type)
      : fail(`${this.type.wgsl}.neg`, `no negation on ${this.type.wgsl}`)
  }
  lt(other: ExprInfo | number) {
    return comparison("<", this, other)
  }
  le(other: ExprInfo | number) {
    return comparison("<=", this, other)
  }
  gt(other: ExprInfo | number) {
    return comparison(">", this, other)
  }
  ge(other: ExprInfo | number) {
    return comparison(">=", this, other)
  }
  eq(other: ExprInfo | number | boolean) {
    return comparison("==", this, other)
  }
  ne(other: ExprInfo | number | boolean) {
    return comparison("!=", this, other)
  }
  and(other: ExprInfo | number | boolean) {
    return bitwise("&", this, other)
  }
  or(other: ExprInfo | number | boolean) {
    return bitwise("|", this, other)
  }
  xor(other: ExprInfo | number) {
    return bitwise("^", this, other)
  }
  not() {
    return isOf(this.type, ["bool"])
      ? unary("!", this, this.type)
      : fail(`${this.type.wgsl}.not`, `no ! on ${this.type.wgsl}`)
  }
  complement() {
    return isOf(this.type, ["i32", "u32"])
      ? unary("~", this, this.type)
      : fail(`${this.type.wgsl}.complement`, `no ~ on ${this.type.wgsl}`)
  }
  shl(other: ExprInfo | number) {
    return shift("<<", this, other)
  }
  shr(other: ExprInfo | number) {
    return shift(">>", this, other)
  }
  /** An element of an array, a column of a matrix or a component of a vector. */
  at(item: ExprInfo | number) {
    return index(this, item)
  }
  swizzle(pattern: string) {
    return swizzle(this, pattern)
  }
  get x() {
    return swizzle(this, "x")
  }
  get y() {
    return swizzle(this, "y")
  }
  get z() {
    return swizzle(this, "z")
  }
  get w() {
    return swizzle(this, "w")
  }
  get r() {
    return swizzle(this, "r")
  }
  get g() {
    return swizzle(this, "g")
  }
  get b() {
    return swizzle(this, "b")
  }
  get a() {
    return swizzle(this, "a")
  }
  get xy() {
    return swizzle(this, "xy")
  }
  get yx() {
    return swizzle(this, "yx")
  }
  get xz() {
    return swizzle(this, "xz")
  }
  get yz() {
    return swizzle(this, "yz")
  }
  get zw() {
    return swizzle(this, "zw")
  }
  get xyz() {
    return swizzle(this, "xyz")
  }
  get rgb() {
    return swizzle(this, "rgb")
  }
  get $() {
    return members(this)
  }
}

/** An expression of type `t`, as the given node. */
export const make = (node: Ast.Expression, wType: WType, refs: ReadonlyArray<Decl> = [], lvalue = false): AnyExpr =>
  new ExprImpl(node, wType, refs, lvalue)

/** A name in expression position. */
export const named = (name: string, wType: WType, refs: ReadonlyArray<Decl> = [], lvalue = false): AnyExpr =>
  make(new Ast.Ident({ name: identifier(name, name) }), wType, refs, lvalue)

/** Whether `x` is an expression built here. */
export const isExpr = (item: unknown): item is AnyExpr => item instanceof ExprImpl

/** A call to a built-in or function returning `wType`. */
export const call = (
  callee: string,
  args: ReadonlyArray<ExprInfo>,
  wType: WType,
  extra: { readonly refs?: ReadonlyArray<Decl>; readonly templateArgs?: Ast.Call["templateArgs"] } = {}
): AnyExpr => {
  const fields = { callee: identifier(callee, callee), args: Array.map(args, (arg) => arg.node) }
  const node =
    extra.templateArgs === undefined
      ? new Ast.Call(fields)
      : new Ast.Call({ ...fields, templateArgs: extra.templateArgs })
  return make(node, wType, mergeRefs([...args, { refs: extra.refs ?? [] }]))
}

/** `&x`, for the built-ins that take a pointer. */
export const addressOf = (exprInfo: ExprInfo): Ast.Expression => new Ast.Unary({ op: "&", operand: exprInfo.node })

// ---------------------------------------------------------------------------
// Scalar, vector and matrix types, which are also their constructors
// ---------------------------------------------------------------------------

type Component<S extends ScalarKind> =
  | Expr<ScalarT<S>>
  | Expr<VecT<S, 2>>
  | Expr<VecT<S, 3>>
  | number
  | (S extends "bool" ? boolean : never)

export interface ScalarType<S extends ScalarKind> extends ScalarT<S> {
  /** A literal, or a conversion from another scalar (`f32(i)`). */
  (x: Expr<ScalarT> | number | (S extends "bool" ? boolean : never)): Expr<ScalarT<S>>
}

export interface VecType<S extends ScalarKind, N extends Width> extends VecT<S, N> {
  /**
   * `vec3f()` is zero, `vec3f(1)` fills every component, and otherwise the
   * parts add up to N components: `vec4f(v.xyz, 1)`. A vector of another
   * scalar kind converts: `vec3f(someVec3u)`.
   */
  (...parts: ReadonlyArray<Component<S> | Expr<VecT<ScalarKind, N>>>): Expr<VecT<S, N>>
}

export interface MatType<N extends Width> extends MatT<N> {
  /** From columns, or the zero matrix given none. */
  (...columns: ReadonlyArray<Expr<VecT<"f32", N>>>): Expr<MatT<N>>
}

// Each type is made once, so `vecOf("f32", 3)` is always the same value.
const scalars = MutableHashMap.empty<ScalarKind, ScalarType<ScalarKind>>()
const vectors = MutableHashMap.empty<string, VecType<ScalarKind, Width>>()
const matrices = MutableHashMap.empty<Width, MatType<Width>>()

const memo = <K, V>(cache: MutableHashMap.MutableHashMap<K, V>, key: K, create: () => V): V =>
  Option.getOrElse(MutableHashMap.get(cache, key), () => {
    const value = create()
    MutableHashMap.set(cache, key, value)
    return value
  })

const makeScalar = <S extends ScalarKind>(value: S): ScalarType<S> => {
  const ast = new Ast.Scalar({ kind: value })
  const self = ((item: ExprInfo | number | boolean) => {
    if (Predicate.isNumber(item) || Predicate.isBoolean(item)) {
      return lift(item, self, value)
    }
    if (item.type.kind !== "scalar") {
      return fail(value, `can't convert a ${item.type.wgsl}`)
    }
    return item.type.scalar === value
      ? item
      : make(new Ast.Construct({ type: ast, args: [item.node] }), self, item.refs)
  }) as ScalarType<S>
  return Object.assign(self, { kind: "scalar" as const, scalar: value, ast, wgsl: value })
}

export const scalar = <S extends ScalarKind>(value: S): ScalarType<S> =>
  memo(scalars, value, () => makeScalar(value) as unknown as ScalarType<ScalarKind>) as unknown as ScalarType<S>

const checkParts = (wgsl: string, scalarKind: ScalarKind, width: Width, parts: ReadonlyArray<ExprInfo>): void => {
  const count = Array.reduce(parts, 0, (sum, part) => sum + componentsOf(part.type))
  if (count !== width) {
    fail(wgsl, `given ${count} components`)
  }
  Option.map(
    Array.findFirst(parts, (part) => !isOf(part.type, [scalarKind])),
    (wrong) => fail(wgsl, `given a ${wrong.type.wgsl}`)
  )
}

const makeVec = <S extends ScalarKind, N extends Width>(
  firstValue: S,
  secondValue: N,
  ast: Ast.Vector,
  wgsl: string
): VecType<S, N> => {
  const self = ((...parts: ReadonlyArray<ExprInfo | number | boolean>) => {
    const lifted = Array.map(parts, (part) => lift(part, scalar(firstValue), wgsl))
    const only = lifted.length === 1 ? Option.fromUndefinedOr(lifted[0]) : Option.none()
    if (Option.isSome(only) && only.value.type.kind === "vec") {
      const type = only.value.type
      if (type.n !== secondValue) {
        return fail(wgsl, `can't convert a ${type.wgsl}`)
      }
      if (type.scalar === firstValue) {
        return only.value
      }
    } else if (Option.isSome(only)) {
      if (!isOf(only.value.type, [firstValue])) {
        return fail(wgsl, `can't splat a ${only.value.type.wgsl}`)
      }
    } else if (Array.isReadonlyArrayNonEmpty(lifted)) {
      checkParts(wgsl, firstValue, secondValue, lifted)
    }
    return make(
      new Ast.Construct({ type: ast, args: Array.map(lifted, (exprInfo) => exprInfo.node) }),
      self,
      mergeRefs(lifted)
    )
  }) as VecType<S, N>
  return Object.assign(self, { kind: "vec" as const, scalar: firstValue, n: secondValue, ast, wgsl })
}

export const vecOf = <S extends ScalarKind, N extends Width>(firstValue: S, secondValue: N): VecType<S, N> => {
  const ast = new Ast.Vector({ size: secondValue, component: firstValue })
  const wgsl = typeText(ast)
  return memo(
    vectors,
    wgsl,
    () => makeVec(firstValue, secondValue, ast, wgsl) as unknown as VecType<ScalarKind, Width>
  ) as unknown as VecType<S, N>
}

const makeMat = <N extends Width>(value: N): MatType<N> => {
  const ast = new Ast.Matrix({ columns: value, rows: value, component: "f32" })
  const wgsl = typeText(ast)
  const self = ((...columns: ReadonlyArray<ExprInfo>) => {
    if (Array.isReadonlyArrayNonEmpty(columns) && columns.length !== value) {
      return fail(wgsl, `needs ${value} columns`)
    }
    const column = vecOf("f32", value)
    Option.map(
      Array.findFirst(columns, (exprInfo) => !sameType(exprInfo.type, column)),
      (wrong) => fail(wgsl, `given a ${wrong.type.wgsl} column`)
    )
    return make(
      new Ast.Construct({ type: ast, args: Array.map(columns, (exprInfo) => exprInfo.node) }),
      self,
      mergeRefs(columns)
    )
  }) as unknown as MatType<N>
  return Object.assign(self, { kind: "mat" as const, n: value, ast, wgsl })
}

export const matOf = <N extends Width>(value: N): MatType<N> =>
  memo(matrices, value, () => makeMat(value) as unknown as MatType<Width>) as unknown as MatType<N>

export const f32 = scalar("f32")
export const i32 = scalar("i32")
export const u32 = scalar("u32")
export const bool = scalar("bool")

// ---------------------------------------------------------------------------
// Arrays and atomics
// ---------------------------------------------------------------------------

/**
 * `array<E, N>`, or the runtime-sized `array<E>` when `length` is left out
 * (the last member of a storage buffer).
 */
export const array = <E extends WType>(element: E, length?: number): ArrayT<E> => {
  const count = Option.fromUndefinedOr(length)
  if (Option.exists(count, (total) => !Number.isInteger(total) || total < 1)) {
    return fail("array", `length ${String(length)} is not a positive integer`)
  }
  const ast = Option.match(count, {
    onNone: () => new Ast.ArrayType({ element: element.ast }),
    onSome: (total) => new Ast.ArrayType({ element: element.ast, count: abstractInt(total) })
  })
  return { kind: "array", element, length: count, ast, wgsl: typeText(ast) }
}

/** `atomic<u32>` or `atomic<i32>`, for storage and workgroup memory. */
export const atomic = <S extends "i32" | "u32">(component: ScalarT<S>): AtomicT<S> => {
  const ast = new Ast.Atomic({ component: component.scalar })
  return { kind: "atomic", scalar: component.scalar, ast, wgsl: typeText(ast) }
}

/** An array value from its elements: `array<vec2<f32>, 3>(…)`. */
export const arrayOf = <E extends WType>(element: E, values: ReadonlyArray<Arg<E>>): Expr<ArrayT<E>> => {
  const type = array(element, values.length)
  const lifted = Array.map(values, (value) => lift(value, element, type.wgsl))
  Option.map(
    Array.findFirst(lifted, (exprInfo) => !sameType(exprInfo.type, element)),
    (wrong) => fail(type.wgsl, `given a ${wrong.type.wgsl}`)
  )
  return make(
    new Ast.Construct({ type: type.ast, args: Array.map(lifted, (exprInfo) => exprInfo.node) }),
    type,
    mergeRefs([...lifted, { refs: declsOf(element) }])
  ) as Expr<ArrayT<E>>
}
