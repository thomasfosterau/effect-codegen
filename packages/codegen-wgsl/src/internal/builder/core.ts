// The builder's core: WGSL types as values, typed expressions over the
// `Ast`, and module-scope declarations. Types and expressions refer to each
// other (constructors are expressions, swizzles make types), so they share
// this module.
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Arr from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Eq from "effect/Equal"
import * as Match from "effect/Match"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import * as R from "effect/Record"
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
export const scalarOf = (t: WType): Option.Option<ScalarKind> =>
  t.kind === "scalar" || t.kind === "vec"
    ? Option.some(t.scalar)
    : t.kind === "mat"
      ? Option.some("f32")
      : Option.none()

/** Whether `t` is a scalar or vector of one of `kinds`. */
export const isOf = (t: WType, kinds: ReadonlyArray<ScalarKind>): boolean =>
  (t.kind === "scalar" || t.kind === "vec") && kinds.includes(t.scalar)

const componentsOf = (t: WType): number => (t.kind === "vec" ? t.n : t.kind === "scalar" ? 1 : Number.NaN)

export const sameType = (a: WType, b: WType): boolean => a.wgsl === b.wgsl

/** Declarations a type needs: the structures inside it. */
export const declsOf = (t: WType): ReadonlyArray<Decl> =>
  t.kind === "struct" ? [t.decl] : t.kind === "array" ? declsOf(t.element) : []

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
  Arr.reduce(xs, Arr.empty<Decl>(), (out, x) => (Arr.isReadonlyArrayEmpty(x.refs) ? out : Arr.union(out, x.refs)))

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

const integerLiteral = (n: number, suffix: Option.Option<"i" | "u">) => {
  const value = new Literal.IntegerLiteral({ value: BigInt(n) })
  return Option.match(suffix, {
    onNone: () => new Ast.IntLiteral({ value }),
    onSome: (s) => new Ast.IntLiteral({ value, suffix: s })
  })
}

/** An integer literal without a suffix, for counts and attributes. */
export const abstractInt = (n: number): Ast.IntLiteral => integerLiteral(n, Option.none())

const numberLiteral = (n: number, s: ScalarKind, where: string): Ast.Expression => {
  if (s === "bool" || !Number.isFinite(n)) {
    return fail(where, `${n} is not a ${s}`)
  }
  if (s === "f32") {
    return new Ast.FloatLiteral({ value: new Literal.FloatLiteral({ value: n }) })
  }
  return Number.isInteger(n) && (s === "i32" || n >= 0)
    ? integerLiteral(n, Option.some(s === "u32" ? "u" : "i"))
    : fail(where, `${n} is not a ${s}`)
}

const scalarLiteral = (x: number | boolean, s: ScalarKind, where: string): Ast.Expression =>
  P.isBoolean(x)
    ? s === "bool"
      ? new Ast.BoolLiteral({ value: new Literal.BooleanLiteral({ value: x }) })
      : fail(where, `${x} is not a ${s}`)
    : numberLiteral(x, s, where)

/** `x` as an expression of type `t`: a number or boolean becomes a literal, splatted for a vector. */
export const lift = (x: ExprInfo | number | boolean, t: WType, where = "literal"): ExprInfo => {
  if (P.isNumber(x) || P.isBoolean(x)) {
    return t.kind === "scalar"
      ? make(scalarLiteral(x, t.scalar, where), t)
      : t.kind === "vec"
        ? make(new Ast.Construct({ type: t.ast, args: [scalarLiteral(x, t.scalar, where)] }), t)
        : fail(where, `${String(x)} can't be a ${t.wgsl}`)
  }
  return x
}

// ---------------------------------------------------------------------------
// Operators
// ---------------------------------------------------------------------------

export type ArithmeticOp = "+" | "-" | "*" | "/" | "%"
export type BitwiseOp = "&" | "|" | "^"
export type ShiftOp = "<<" | ">>"
type ComparisonOp = "<" | "<=" | ">" | ">=" | "==" | "!="

const binary = (op: Ast.BinaryOperator, a: ExprInfo, b: ExprInfo, t: WType): AnyExpr =>
  make(new Ast.Binary({ op, left: a.node, right: b.node }), t, mergeRefs([a, b]))

const unary = (op: Ast.UnaryOperator, a: ExprInfo, t: WType): AnyExpr =>
  make(new Ast.Unary({ op, operand: a.node }), t, a.refs)

// Matrices add and subtract matrices of their size, and multiply by
// matrices, vectors of their size and scalars.
const matrixWith = (op: ArithmeticOp, m: MatT, other: WType): Option.Option<WType> =>
  other.kind === "mat"
    ? Option.liftPredicate(m, () => other.n === m.n && op !== "/" && op !== "%")
    : op !== "*"
      ? Option.none()
      : other.kind === "scalar"
        ? Option.some(m)
        : Option.liftPredicate(other, (v) => v.kind === "vec" && v.n === m.n)

const matrixProduct = (op: ArithmeticOp, a: WType, b: WType): Option.Option<WType> =>
  a.kind === "mat" ? matrixWith(op, a, b) : b.kind === "mat" ? matrixWith(op, b, a) : Option.none()

const arithmeticType = (op: ArithmeticOp, a: WType, b: WType): Option.Option<WType> => {
  if (!Eq.equals(scalarOf(a), scalarOf(b))) {
    return Option.none()
  }
  if (a.kind === "mat" || b.kind === "mat") {
    return matrixProduct(op, a, b)
  }
  if (sameType(a, b)) {
    return Option.some(a)
  }
  return a.kind === "vec" && b.kind === "scalar"
    ? Option.some(a)
    : a.kind === "scalar" && b.kind === "vec"
      ? Option.some(b)
      : Option.none()
}

/** `a op b` for `+ - * / %`. A number meets a vector or matrix as a scalar: WGSL scales by one. */
export const arithmetic = (op: ArithmeticOp, a: ExprInfo, other: ExprInfo | number): AnyExpr => {
  const where = `${a.type.wgsl} ${op}`
  if (!isOf(a.type, ["f32", "i32", "u32"]) && a.type.kind !== "mat") {
    return fail(where, `no ${op} on ${a.type.wgsl}`)
  }
  const element = a.type.kind === "scalar" ? a.type : scalar(Option.getOrElse(scalarOf(a.type), () => "f32" as const))
  const b = lift(other, element, where)
  return Option.match(arithmeticType(op, a.type, b.type), {
    onNone: () => fail(where, `can't ${op} a ${a.type.wgsl} and a ${b.type.wgsl}`),
    onSome: (t) => binary(op, a, b, t)
  })
}

// The right operand lifted to the left's type, which it must then have.
const sameTypeOperand = (op: string, a: ExprInfo, other: ExprInfo | number | boolean, verb: string) => {
  const t = a.type
  const where = `${t.wgsl} ${op}`
  const b = lift(other, t, where)
  return sameType(t, b.type) ? { t, where, b } : fail(where, `can't ${verb} a ${t.wgsl} and a ${b.type.wgsl}`)
}

const comparison = (op: ComparisonOp, a: ExprInfo, other: ExprInfo | number | boolean): AnyExpr => {
  const { t, where, b } = sameTypeOperand(op, a, other, "compare")
  if (t.kind !== "scalar" && t.kind !== "vec") {
    return fail(where, `can't compare a ${t.wgsl} and a ${b.type.wgsl}`)
  }
  if (t.scalar === "bool" && op !== "==" && op !== "!=") {
    return fail(where, `no ${op} on ${t.wgsl}`)
  }
  return binary(op, a, b, t.kind === "vec" ? vecOf("bool", t.n) : bool)
}

/** `a op b` for `& | ^`; on scalar bools, `&` and `|` are `&&` and `||`. */
export const bitwise = (op: BitwiseOp, a: ExprInfo, other: ExprInfo | number | boolean): AnyExpr => {
  const { t, where, b } = sameTypeOperand(op, a, other, op)
  if (t.kind === "scalar" && t.scalar === "bool" && op !== "^") {
    return binary(op === "&" ? "&&" : "||", a, b, t)
  }
  const allowed = isOf(t, ["i32", "u32"]) || (isOf(t, ["bool"]) && op !== "^")
  return allowed ? binary(op, a, b, t) : fail(where, `no ${op} on ${t.wgsl}`)
}

/** `a << b` or `a >> b`, shifting by a `u32` (or a `u32` vector for a vector). */
export const shift = (op: ShiftOp, a: ExprInfo, other: ExprInfo | number): AnyExpr => {
  const t = a.type
  const where = `${t.wgsl} ${op}`
  if (!isOf(t, ["i32", "u32"])) {
    return fail(where, `no ${op} on ${t.wgsl}`)
  }
  const by = t.kind === "vec" ? vecOf("u32", t.n) : u32
  const b = lift(other, by, where)
  return sameType(b.type, by) ? binary(op, a, b, t) : fail(where, `shifts by a ${by.wgsl}, not a ${b.type.wgsl}`)
}

const swizzleSets = ["xyzw", "rgba"] as const

const isSwizzle = (pattern: string, n: number): boolean =>
  Arr.some(swizzleSets, (set) => new RegExp(`^[${set.slice(0, n)}]{1,4}$`).test(pattern))

const elementType = (t: WType, where: string): WType =>
  Match.value(t).pipe(
    Match.discriminators("kind")({
      array: (a): WType => a.element,
      mat: (m): WType => vecOf("f32", m.n),
      vec: (v): WType => scalar(v.scalar)
    }),
    Match.orElse((other) => fail(where, `can't index a ${other.wgsl}`))
  )

const index = (a: ExprInfo, i: ExprInfo | number): AnyExpr => {
  const t = a.type
  const where = `${t.wgsl}.at`
  const at = lift(i, u32, where)
  if (!(at.type.kind === "scalar" && isOf(at.type, ["u32", "i32"]))) {
    return fail(where, `indexes with a u32 or i32, not a ${at.type.wgsl}`)
  }
  const outOfBounds = P.isNumber(i) && t.kind === "array" && Option.exists(t.length, (length) => i < 0 || i >= length)
  return outOfBounds
    ? fail(where, `index ${String(i)} is out of bounds`)
    : make(new Ast.Index({ base: a.node, index: at.node }), elementType(t, where), mergeRefs([a, at]), a.lvalue)
}

const swizzle = (a: ExprInfo, pattern: string): AnyExpr => {
  const t = a.type
  const where = `${t.wgsl}.${pattern}`
  if (t.kind !== "vec" || !isSwizzle(pattern, t.n)) {
    return fail(where, `no swizzle .${pattern} on ${t.wgsl}`)
  }
  const type = pattern.length === 1 ? scalar(t.scalar) : vecOf(t.scalar, pattern.length as Width)
  // Only a single component can be assigned to: WGSL has no swizzle assignment.
  return make(
    new Ast.Member({ base: a.node, member: identifier(pattern, where) }),
    type,
    a.refs,
    a.lvalue && pattern.length === 1
  )
}

const members = (a: ExprInfo): Record<string, AnyExpr> => {
  const t = a.type
  return t.kind === "struct"
    ? R.map(t.fields, (type, key) =>
        make(new Ast.Member({ base: a.node, member: identifier(key, `${t.name}.${key}`) }), type, a.refs, a.lvalue)
      )
    : fail(`${t.wgsl}.$`, `${t.wgsl} has no members`)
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

  add(b: ExprInfo | number) {
    return arithmetic("+", this, b)
  }
  sub(b: ExprInfo | number) {
    return arithmetic("-", this, b)
  }
  mul(b: ExprInfo | number) {
    return arithmetic("*", this, b)
  }
  div(b: ExprInfo | number) {
    return arithmetic("/", this, b)
  }
  rem(b: ExprInfo | number) {
    return arithmetic("%", this, b)
  }
  neg() {
    return isOf(this.type, ["f32", "i32"])
      ? unary("-", this, this.type)
      : fail(`${this.type.wgsl}.neg`, `no negation on ${this.type.wgsl}`)
  }
  lt(b: ExprInfo | number) {
    return comparison("<", this, b)
  }
  le(b: ExprInfo | number) {
    return comparison("<=", this, b)
  }
  gt(b: ExprInfo | number) {
    return comparison(">", this, b)
  }
  ge(b: ExprInfo | number) {
    return comparison(">=", this, b)
  }
  eq(b: ExprInfo | number | boolean) {
    return comparison("==", this, b)
  }
  ne(b: ExprInfo | number | boolean) {
    return comparison("!=", this, b)
  }
  and(b: ExprInfo | number | boolean) {
    return bitwise("&", this, b)
  }
  or(b: ExprInfo | number | boolean) {
    return bitwise("|", this, b)
  }
  xor(b: ExprInfo | number) {
    return bitwise("^", this, b)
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
  shl(b: ExprInfo | number) {
    return shift("<<", this, b)
  }
  shr(b: ExprInfo | number) {
    return shift(">>", this, b)
  }
  /** An element of an array, a column of a matrix or a component of a vector. */
  at(i: ExprInfo | number) {
    return index(this, i)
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
export const make = (node: Ast.Expression, t: WType, refs: ReadonlyArray<Decl> = [], lvalue = false): AnyExpr =>
  new ExprImpl(node, t, refs, lvalue)

/** A name in expression position. */
export const named = (name: string, t: WType, refs: ReadonlyArray<Decl> = [], lvalue = false): AnyExpr =>
  make(new Ast.Ident({ name: identifier(name, name) }), t, refs, lvalue)

/** Whether `x` is an expression built here. */
export const isExpr = (x: unknown): x is AnyExpr => x instanceof ExprImpl

/** A call to a built-in or function returning `t`. */
export const call = (
  callee: string,
  args: ReadonlyArray<ExprInfo>,
  t: WType,
  extra: { readonly refs?: ReadonlyArray<Decl>; readonly templateArgs?: Ast.Call["templateArgs"] } = {}
): AnyExpr => {
  const fields = { callee: identifier(callee, callee), args: Arr.map(args, (a) => a.node) }
  const node =
    extra.templateArgs === undefined
      ? new Ast.Call(fields)
      : new Ast.Call({ ...fields, templateArgs: extra.templateArgs })
  return make(node, t, mergeRefs([...args, { refs: extra.refs ?? [] }]))
}

/** `&x`, for the built-ins that take a pointer. */
export const addressOf = (x: ExprInfo): Ast.Expression => new Ast.Unary({ op: "&", operand: x.node })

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

const makeScalar = <S extends ScalarKind>(s: S): ScalarType<S> => {
  const ast = new Ast.Scalar({ kind: s })
  const self = ((x: ExprInfo | number | boolean) => {
    if (P.isNumber(x) || P.isBoolean(x)) {
      return lift(x, self, s)
    }
    if (x.type.kind !== "scalar") {
      return fail(s, `can't convert a ${x.type.wgsl}`)
    }
    return x.type.scalar === s ? x : make(new Ast.Construct({ type: ast, args: [x.node] }), self, x.refs)
  }) as ScalarType<S>
  return Object.assign(self, { kind: "scalar" as const, scalar: s, ast, wgsl: s })
}

export const scalar = <S extends ScalarKind>(s: S): ScalarType<S> =>
  memo(scalars, s, () => makeScalar(s) as unknown as ScalarType<ScalarKind>) as unknown as ScalarType<S>

const checkParts = (wgsl: string, s: ScalarKind, n: Width, parts: ReadonlyArray<ExprInfo>): void => {
  const count = Arr.reduce(parts, 0, (sum, p) => sum + componentsOf(p.type))
  if (count !== n) {
    fail(wgsl, `given ${count} components`)
  }
  Option.map(
    Arr.findFirst(parts, (p) => !isOf(p.type, [s])),
    (wrong) => fail(wgsl, `given a ${wrong.type.wgsl}`)
  )
}

const makeVec = <S extends ScalarKind, N extends Width>(s: S, n: N, ast: Ast.Vector, wgsl: string): VecType<S, N> => {
  const self = ((...parts: ReadonlyArray<ExprInfo | number | boolean>) => {
    const lifted = Arr.map(parts, (p) => lift(p, scalar(s), wgsl))
    const only = lifted.length === 1 ? Option.fromUndefinedOr(lifted[0]) : Option.none()
    if (Option.isSome(only) && only.value.type.kind === "vec") {
      const t = only.value.type
      if (t.n !== n) {
        return fail(wgsl, `can't convert a ${t.wgsl}`)
      }
      if (t.scalar === s) {
        return only.value
      }
    } else if (Option.isSome(only)) {
      if (!isOf(only.value.type, [s])) {
        return fail(wgsl, `can't splat a ${only.value.type.wgsl}`)
      }
    } else if (Arr.isReadonlyArrayNonEmpty(lifted)) {
      checkParts(wgsl, s, n, lifted)
    }
    return make(new Ast.Construct({ type: ast, args: Arr.map(lifted, (p) => p.node) }), self, mergeRefs(lifted))
  }) as VecType<S, N>
  return Object.assign(self, { kind: "vec" as const, scalar: s, n, ast, wgsl })
}

export const vecOf = <S extends ScalarKind, N extends Width>(s: S, n: N): VecType<S, N> => {
  const ast = new Ast.Vector({ size: n, component: s })
  const wgsl = typeText(ast)
  return memo(
    vectors,
    wgsl,
    () => makeVec(s, n, ast, wgsl) as unknown as VecType<ScalarKind, Width>
  ) as unknown as VecType<S, N>
}

const makeMat = <N extends Width>(n: N): MatType<N> => {
  const ast = new Ast.Matrix({ columns: n, rows: n, component: "f32" })
  const wgsl = typeText(ast)
  const self = ((...columns: ReadonlyArray<ExprInfo>) => {
    if (Arr.isReadonlyArrayNonEmpty(columns) && columns.length !== n) {
      return fail(wgsl, `needs ${n} columns`)
    }
    const column = vecOf("f32", n)
    Option.map(
      Arr.findFirst(columns, (c) => !sameType(c.type, column)),
      (wrong) => fail(wgsl, `given a ${wrong.type.wgsl} column`)
    )
    return make(new Ast.Construct({ type: ast, args: Arr.map(columns, (c) => c.node) }), self, mergeRefs(columns))
  }) as unknown as MatType<N>
  return Object.assign(self, { kind: "mat" as const, n, ast, wgsl })
}

export const matOf = <N extends Width>(n: N): MatType<N> =>
  memo(matrices, n, () => makeMat(n) as unknown as MatType<Width>) as unknown as MatType<N>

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
  if (Option.exists(count, (n) => !Number.isInteger(n) || n < 1)) {
    return fail("array", `length ${String(length)} is not a positive integer`)
  }
  const ast = Option.match(count, {
    onNone: () => new Ast.ArrayType({ element: element.ast }),
    onSome: (n) => new Ast.ArrayType({ element: element.ast, count: abstractInt(n) })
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
  const lifted = Arr.map(values, (v) => lift(v, element, type.wgsl))
  Option.map(
    Arr.findFirst(lifted, (v) => !sameType(v.type, element)),
    (wrong) => fail(type.wgsl, `given a ${wrong.type.wgsl}`)
  )
  return make(
    new Ast.Construct({ type: type.ast, args: Arr.map(lifted, (v) => v.node) }),
    type,
    mergeRefs([...lifted, { refs: declsOf(element) }])
  ) as Expr<ArrayT<E>>
}
