// WGSL's built-in functions, typed. Numbers become literals of the type of
// the first expression argument.
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import * as Ast from "../../Ast.ts"
import {
  type Arg,
  type AtomicT,
  type Bool,
  type Expr,
  type ExprInfo,
  type F32,
  type FloatT,
  type IntT,
  type MatT,
  type NumericT,
  type ScalarKind,
  type ScalarT,
  type U32,
  type VecT,
  type Width,
  type WType,
  addressOf,
  bool,
  call,
  f32,
  fail,
  identifier,
  isOf,
  lift,
  make,
  sameType,
  scalar,
  u32,
  vecOf
} from "./core.ts"

type Kinds = ReadonlyArray<ScalarKind>
const floats: Kinds = ["f32"]
const numbers: Kinds = ["f32", "i32", "u32"]
const signed: Kinds = ["f32", "i32"]
const integers: Kinds = ["i32", "u32"]

const typeOfArgs = (name: string, args: ReadonlyArray<ExprInfo | number>): WType =>
  Option.match(
    Arr.findFirst(args, (a): a is ExprInfo => !P.isNumber(a)),
    {
      onNone: () => fail(name, "needs at least one expression argument"),
      onSome: (a) => a.type
    }
  )

const checkKinds = (name: string, t: WType, kinds: Kinds): WType =>
  isOf(t, kinds) ? t : fail(name, `takes ${kinds.join(", ")} or vectors of them, not a ${t.wgsl}`)

/** Lifts every argument to `t` and checks it has that type. */
const same = (name: string, t: WType, args: ReadonlyArray<ExprInfo | number>): ReadonlyArray<ExprInfo> =>
  Arr.map(args, (a) => {
    const lifted = lift(a, t, name)
    return sameType(lifted.type, t) ? lifted : fail(name, `takes ${t.wgsl} arguments, not a ${lifted.type.wgsl}`)
  })

/** A built-in taking and giving values of one type. */
const uniform =
  (name: string, kinds: Kinds) =>
  (...args: ReadonlyArray<ExprInfo | number>) => {
    const t = checkKinds(name, typeOfArgs(name, args), kinds)
    return call(name, same(name, t, args), t)
  }

type Unary<K extends WType> = <T extends K>(x: Expr<T>) => Expr<T>
type Binary<K extends WType> = <T extends K>(a: Arg<T>, b: Arg<T>) => Expr<T>
type Ternary<K extends WType> = <T extends K>(a: Arg<T>, b: Arg<T>, c: Arg<T>) => Expr<T>

const floatUnary = (name: string) => uniform(name, floats) as Unary<FloatT>

export const acos = floatUnary("acos")
export const acosh = floatUnary("acosh")
export const asin = floatUnary("asin")
export const asinh = floatUnary("asinh")
export const atan = floatUnary("atan")
export const atanh = floatUnary("atanh")
export const ceil = floatUnary("ceil")
export const cos = floatUnary("cos")
export const cosh = floatUnary("cosh")
export const degrees = floatUnary("degrees")
export const exp = floatUnary("exp")
export const exp2 = floatUnary("exp2")
export const floor = floatUnary("floor")
export const fract = floatUnary("fract")
export const inverseSqrt = floatUnary("inverseSqrt")
export const log = floatUnary("log")
export const log2 = floatUnary("log2")
export const radians = floatUnary("radians")
export const round = floatUnary("round")
export const saturate = floatUnary("saturate")
export const sin = floatUnary("sin")
export const sinh = floatUnary("sinh")
export const sqrt = floatUnary("sqrt")
export const tan = floatUnary("tan")
export const tanh = floatUnary("tanh")
export const trunc = floatUnary("trunc")

export const abs = uniform("abs", numbers) as Unary<NumericT>
export const sign = uniform("sign", signed) as Unary<ScalarT<"f32" | "i32"> | VecT<"f32" | "i32">>

export const atan2 = uniform("atan2", floats) as Binary<FloatT>
export const pow = uniform("pow", floats) as Binary<FloatT>
export const step = uniform("step", floats) as Binary<FloatT>
export const min = uniform("min", numbers) as Binary<NumericT>
export const max = uniform("max", numbers) as Binary<NumericT>
export const clamp = uniform("clamp", numbers) as Ternary<NumericT>
export const smoothstep = uniform("smoothstep", floats) as Ternary<FloatT>
export const fma = uniform("fma", floats) as Ternary<FloatT>

/** `mix(a, b, t)`: `a * (1 - t) + b * t`, with `t` a vector like `a` or one scalar. */
export const mix = <T extends FloatT>(a: Arg<T>, b: Arg<T>, t: Arg<T> | Expr<F32>): Expr<T> => {
  const type = checkKinds("mix", typeOfArgs("mix", [a, b]), floats)
  const by = lift(t, type, "mix")
  return sameType(by.type, type) || sameType(by.type, f32)
    ? (call("mix", [...same("mix", type, [a, b]), by], type) as Expr<T>)
    : fail("mix", `blends by a ${type.wgsl} or f32, not a ${by.type.wgsl}`)
}

const vector = (name: string, x: ExprInfo): VecT =>
  x.type.kind === "vec" && x.type.scalar !== "bool" ? x.type : fail(name, `takes a vector, not a ${x.type.wgsl}`)

export const dot = <S extends "f32" | "i32" | "u32", N extends Width>(
  a: Expr<VecT<S, N>>,
  b: Expr<VecT<S, N>>
): Expr<ScalarT<S>> => {
  const t = vector("dot", a)
  return call("dot", same("dot", t, [a, b]), scalar(t.scalar)) as Expr<ScalarT<S>>
}

export const cross = (a: Expr<VecT<"f32", 3>>, b: Expr<VecT<"f32", 3>>): Expr<VecT<"f32", 3>> =>
  call("cross", same("cross", vecOf("f32", 3), [a, b]), vecOf("f32", 3)) as Expr<VecT<"f32", 3>>

export const length = <T extends FloatT>(x: Expr<T>): Expr<F32> =>
  call("length", same("length", checkKinds("length", x.type, floats), [x]), f32) as Expr<F32>

export const distance = <T extends FloatT>(a: Expr<T>, b: Arg<T>): Expr<F32> =>
  call("distance", same("distance", checkKinds("distance", a.type, floats), [a, b]), f32) as Expr<F32>

export const normalize = <N extends Width>(x: Expr<VecT<"f32", N>>): Expr<VecT<"f32", N>> =>
  call("normalize", same("normalize", vector("normalize", x), [x]), x.type) as Expr<VecT<"f32", N>>

/** `reflect(incident, normal)`. */
export const reflect = <N extends Width>(e: Expr<VecT<"f32", N>>, n: Expr<VecT<"f32", N>>): Expr<VecT<"f32", N>> =>
  call("reflect", same("reflect", vector("reflect", e), [e, n]), e.type) as Expr<VecT<"f32", N>>

const matrix = (name: string, m: ExprInfo): MatT =>
  m.type.kind === "mat" ? m.type : fail(name, `takes a matrix, not a ${m.type.wgsl}`)

export const transpose = <N extends Width>(m: Expr<MatT<N>>): Expr<MatT<N>> =>
  call("transpose", [m], matrix("transpose", m)) as Expr<MatT<N>>

export const determinant = <N extends Width>(m: Expr<MatT<N>>): Expr<F32> => {
  matrix("determinant", m)
  return call("determinant", [m], f32) as Expr<F32>
}

const selects = (type: WType, cond: WType): boolean =>
  sameType(cond, bool) || (type.kind === "vec" && cond.kind === "vec" && cond.n === type.n && cond.scalar === "bool")

/** `select(ifFalse, ifTrue, cond)`, component-wise for a vector condition. */
export const select = <T extends WType>(
  ifFalse: Arg<T>,
  ifTrue: Arg<T>,
  cond: Expr<Bool> | Expr<VecT<"bool">> | boolean
): Expr<T> => {
  const type = typeOfArgs("select", [ifFalse, ifTrue])
  const c = lift(cond, bool, "select")
  return selects(type, c.type)
    ? (call("select", [...same("select", type, [ifFalse, ifTrue]), c], type) as Expr<T>)
    : fail("select", `can't select a ${type.wgsl} by a ${c.type.wgsl}`)
}

/** Whether every component of a bool vector is true. */
export const all = (v: Expr<VecT<"bool">>): Expr<Bool> => call("all", [v], bool) as Expr<Bool>

/** Whether any component of a bool vector is true. */
export const any = (v: Expr<VecT<"bool">>): Expr<Bool> => call("any", [v], bool) as Expr<Bool>

/** The number of elements in a runtime-sized array binding. */
export const arrayLength = (array: ExprInfo & { readonly type: { readonly kind: "array" } }): Expr<U32> =>
  array.type.kind === "array" && Option.isNone(array.type.length)
    ? (make(
        new Ast.Call({ callee: identifier("arrayLength", "arrayLength"), args: [addressOf(array)] }),
        u32,
        array.refs
      ) as Expr<U32>)
    : fail("arrayLength", `takes a runtime-sized array, not a ${array.type.wgsl}`)

const widthOf = (t: WType): number => (t.kind === "vec" ? t.n : t.kind === "scalar" ? 1 : 0)

/** `bitcast<T>(x)`: the same bits read as another 32-bit type. */
export const bitcast = <T extends ScalarT<"f32" | "i32" | "u32"> | VecT<"f32" | "i32" | "u32">>(
  type: T,
  x: ExprInfo
): Expr<T> =>
  widthOf(type) !== 0 && widthOf(type) === widthOf(x.type) && isOf(x.type, numbers)
    ? (call("bitcast", [x], type, { templateArgs: [type.ast] }) as Expr<T>)
    : fail("bitcast", `can't reinterpret a ${x.type.wgsl} as a ${type.wgsl}`)

const intUnary = (name: string) => uniform(name, integers) as Unary<IntT>

export const countOneBits = intUnary("countOneBits")
export const countLeadingZeros = intUnary("countLeadingZeros")
export const countTrailingZeros = intUnary("countTrailingZeros")
export const firstLeadingBit = intUnary("firstLeadingBit")
export const firstTrailingBit = intUnary("firstTrailingBit")
export const reverseBits = intUnary("reverseBits")

/** `extractBits(e, offset, count)`. */
export const extractBits = <T extends IntT>(e: Expr<T>, offset: Arg<U32>, count: Arg<U32>): Expr<T> =>
  call(
    "extractBits",
    [...same("extractBits", checkKinds("extractBits", e.type, integers), [e]), lift(offset, u32), lift(count, u32)],
    e.type
  ) as Expr<T>

/** `insertBits(e, newbits, offset, count)`. */
export const insertBits = <T extends IntT>(e: Expr<T>, newbits: Arg<T>, offset: Arg<U32>, count: Arg<U32>): Expr<T> => {
  const t = checkKinds("insertBits", e.type, integers)
  return call("insertBits", [...same("insertBits", t, [e, newbits]), lift(offset, u32), lift(count, u32)], t) as Expr<T>
}

export const pack2x16float = (v: Expr<VecT<"f32", 2>>): Expr<U32> =>
  call("pack2x16float", same("pack2x16float", vecOf("f32", 2), [v]), u32) as Expr<U32>
export const unpack2x16float = (x: Arg<U32>): Expr<VecT<"f32", 2>> =>
  call("unpack2x16float", [lift(x, u32)], vecOf("f32", 2)) as Expr<VecT<"f32", 2>>
export const pack4x8unorm = (v: Expr<VecT<"f32", 4>>): Expr<U32> =>
  call("pack4x8unorm", same("pack4x8unorm", vecOf("f32", 4), [v]), u32) as Expr<U32>
export const unpack4x8unorm = (x: Arg<U32>): Expr<VecT<"f32", 4>> =>
  call("unpack4x8unorm", [lift(x, u32)], vecOf("f32", 4)) as Expr<VecT<"f32", 4>>

// ---------------------------------------------------------------------------
// Atomics and workgroup loads
// ---------------------------------------------------------------------------

type AtomicExpr<S extends "i32" | "u32"> = ExprInfo & { readonly type: AtomicT<S> }

const atomicOperand = (name: string, target: ExprInfo): ScalarT<"i32" | "u32"> =>
  target.type.kind === "atomic" ? scalar(target.type.scalar) : fail(name, `takes an atomic, not a ${target.type.wgsl}`)

const pointerCall = (name: string, target: ExprInfo, args: ReadonlyArray<ExprInfo>, t: WType) =>
  make(
    new Ast.Call({ callee: identifier(name, name), args: [addressOf(target), ...Arr.map(args, (a) => a.node)] }),
    t,
    Arr.union(
      target.refs,
      Arr.flatMap(args, (a) => a.refs)
    )
  )

const atomicRmw =
  (name: string) =>
  <S extends "i32" | "u32">(target: AtomicExpr<S>, value: Expr<ScalarT<S>> | number): Expr<ScalarT<S>> => {
    const element = atomicOperand(name, target)
    return pointerCall(name, target, same(name, element, [value]), element) as Expr<ScalarT<S>>
  }

/** `atomicLoad(&target)`. */
export const atomicLoad = <S extends "i32" | "u32">(target: AtomicExpr<S>): Expr<ScalarT<S>> =>
  pointerCall("atomicLoad", target, [], atomicOperand("atomicLoad", target)) as Expr<ScalarT<S>>

export const atomicAdd = atomicRmw("atomicAdd")
export const atomicSub = atomicRmw("atomicSub")
export const atomicMax = atomicRmw("atomicMax")
export const atomicMin = atomicRmw("atomicMin")
export const atomicAnd = atomicRmw("atomicAnd")
export const atomicOr = atomicRmw("atomicOr")
export const atomicXor = atomicRmw("atomicXor")
export const atomicExchange = atomicRmw("atomicExchange")

/**
 * `workgroupUniformLoad(&x)`: a workgroup variable's value, the same for
 * every invocation, after a barrier.
 */
export const workgroupUniformLoad = <T extends WType>(x: Expr<T>): Expr<T> =>
  x.type.kind === "atomic"
    ? fail("workgroupUniformLoad", "takes a non-atomic workgroup variable")
    : (pointerCall("workgroupUniformLoad", x, [], x.type) as Expr<T>)
