/**
 * Typed WGSL, built with Effect. Shaders are values: types, expressions,
 * functions, bindings and entry points that compose like any other
 * TypeScript, and that print through the `Ast` and `Printer` rather than as
 * strings. `compile` links a module from its entry points.
 *
 * @since 0.0.1
 */
import * as block from "./internal/builder/block.ts"
import * as builtins from "./internal/builder/builtins.ts"
import * as core from "./internal/builder/core.ts"
import * as decl from "./internal/builder/decl.ts"
import * as link from "./internal/builder/link.ts"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A shader the builder can't make: an ill-typed expression, a statement in
 * the wrong place, or a module that doesn't link.
 *
 * @since 0.0.1
 * @category errors
 */
export const BuilderError = core.BuilderError

/**
 * @since 0.0.1
 * @category errors
 */
export type BuilderError = core.BuilderError

/**
 * @since 0.0.1
 * @category types
 */
export type ScalarKind = core.ScalarKind

/**
 * @since 0.0.1
 * @category types
 */
export type Width = core.Width

/**
 * @since 0.0.1
 * @category types
 */
export type ScalarT<S extends ScalarKind = ScalarKind> = core.ScalarT<S>

/**
 * @since 0.0.1
 * @category types
 */
export type VecT<S extends ScalarKind = ScalarKind, N extends Width = Width> = core.VecT<S, N>

/**
 * A square `f32` matrix, `matNxN<f32>`.
 *
 * @since 0.0.1
 * @category types
 */
export type MatT<N extends Width = Width> = core.MatT<N>

/**
 * @since 0.0.1
 * @category types
 */
export type Fields = core.Fields

/**
 * @since 0.0.1
 * @category types
 */
export type StructT<F extends Fields = Fields> = core.StructT<F>

/**
 * @since 0.0.1
 * @category types
 */
export type ArrayT<E extends WType = WType> = core.ArrayT<E>

/**
 * @since 0.0.1
 * @category types
 */
export type AtomicT<S extends "i32" | "u32" = "i32" | "u32"> = core.AtomicT<S>

/**
 * Any type the builder can name.
 *
 * @since 0.0.1
 * @category types
 */
export type WType = core.WType

/**
 * `f32`, also its constructor: `f32(1)` is a literal, `f32(i)` converts.
 *
 * @since 0.0.1
 * @category types
 */
export const f32 = core.f32

/**
 * @since 0.0.1
 * @category types
 */
export const i32 = core.i32

/**
 * @since 0.0.1
 * @category types
 */
export const u32 = core.u32

/**
 * @since 0.0.1
 * @category types
 */
export const bool = core.bool

/**
 * `vec2<f32>`, also its constructor: `vec2f(1, 2)`, `vec2f(0)`.
 *
 * @since 0.0.1
 * @category types
 */
export const vec2f = core.vecOf("f32", 2)

/**
 * @since 0.0.1
 * @category types
 */
export const vec3f = core.vecOf("f32", 3)

/**
 * @since 0.0.1
 * @category types
 */
export const vec4f = core.vecOf("f32", 4)

/**
 * @since 0.0.1
 * @category types
 */
export const vec2i = core.vecOf("i32", 2)

/**
 * @since 0.0.1
 * @category types
 */
export const vec3i = core.vecOf("i32", 3)

/**
 * @since 0.0.1
 * @category types
 */
export const vec4i = core.vecOf("i32", 4)

/**
 * @since 0.0.1
 * @category types
 */
export const vec2u = core.vecOf("u32", 2)

/**
 * @since 0.0.1
 * @category types
 */
export const vec3u = core.vecOf("u32", 3)

/**
 * @since 0.0.1
 * @category types
 */
export const vec4u = core.vecOf("u32", 4)

/**
 * @since 0.0.1
 * @category types
 */
export const vec2b = core.vecOf("bool", 2)

/**
 * @since 0.0.1
 * @category types
 */
export const vec3b = core.vecOf("bool", 3)

/**
 * @since 0.0.1
 * @category types
 */
export const vec4b = core.vecOf("bool", 4)

/**
 * `mat2x2<f32>`, also its constructor from columns.
 *
 * @since 0.0.1
 * @category types
 */
export const mat2x2f = core.matOf(2)

/**
 * @since 0.0.1
 * @category types
 */
export const mat3x3f = core.matOf(3)

/**
 * @since 0.0.1
 * @category types
 */
export const mat4x4f = core.matOf(4)

/**
 * `array<E, N>`, or the runtime-sized `array<E>` when `length` is left out.
 *
 * @since 0.0.1
 * @category types
 */
export const array = core.array

/**
 * An array value from its elements.
 *
 * @since 0.0.1
 * @category types
 */
export const arrayOf = core.arrayOf

/**
 * `atomic<u32>` or `atomic<i32>`, for storage and workgroup memory.
 *
 * @since 0.0.1
 * @category types
 */
export const atomic = core.atomic

/**
 * A structure, also its constructor (`Particle.make({ … })`). Members keep
 * the order they are given in.
 *
 * @since 0.0.1
 * @category types
 */
export const struct = decl.struct

/**
 * @since 0.0.1
 * @category types
 */
export type StructType<F extends Fields> = decl.StructType<F>

/**
 * The three `u32` workgroup counts `dispatchWorkgroupsIndirect` reads, for a
 * kernel that sizes the next dispatch.
 *
 * @since 0.0.1
 * @category types
 */
export const DispatchIndirectArgs = decl.DispatchIndirectArgs

/**
 * WGSL's memory layout of a host-shareable type: size, alignment, an
 * array's stride and a structure's member offsets.
 *
 * @since 0.0.1
 * @category types
 */
export const layout = link.layout

/**
 * @since 0.0.1
 * @category types
 */
export type Layout = link.Layout

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

/**
 * A typed WGSL expression, with the operations WGSL allows on its type:
 * arithmetic, comparison and bitwise methods, swizzles, `at` for elements
 * and `$` for structure members. Numbers become literals of the type they
 * meet (`i.add(1)` is `i + 1u` for a `u32`).
 *
 * @since 0.0.1
 * @category expressions
 */
export type Expr<T extends WType> = core.Expr<T>

/**
 * A number becomes a literal of the type it meets.
 *
 * @since 0.0.1
 * @category expressions
 */
export type Arg<T extends WType> = core.Arg<T>

/**
 * @since 0.0.1
 * @category expressions
 */
export const abs = builtins.abs
/**
 * @since 0.0.1
 * @category expressions
 */
export const acos = builtins.acos
/**
 * @since 0.0.1
 * @category expressions
 */
export const acosh = builtins.acosh
/**
 * @since 0.0.1
 * @category expressions
 */
export const all = builtins.all
/**
 * @since 0.0.1
 * @category expressions
 */
export const any = builtins.any
/**
 * The element count of a runtime-sized array binding.
 *
 * @since 0.0.1
 * @category expressions
 */
export const arrayLength = builtins.arrayLength
/**
 * @since 0.0.1
 * @category expressions
 */
export const asin = builtins.asin
/**
 * @since 0.0.1
 * @category expressions
 */
export const asinh = builtins.asinh
/**
 * @since 0.0.1
 * @category expressions
 */
export const atan = builtins.atan
/**
 * @since 0.0.1
 * @category expressions
 */
export const atan2 = builtins.atan2
/**
 * @since 0.0.1
 * @category expressions
 */
export const atanh = builtins.atanh
/**
 * `bitcast<T>(x)`: the same bits read as another 32-bit type.
 *
 * @since 0.0.1
 * @category expressions
 */
export const bitcast = builtins.bitcast
/**
 * @since 0.0.1
 * @category expressions
 */
export const ceil = builtins.ceil
/**
 * @since 0.0.1
 * @category expressions
 */
export const clamp = builtins.clamp
/**
 * @since 0.0.1
 * @category expressions
 */
export const cos = builtins.cos
/**
 * @since 0.0.1
 * @category expressions
 */
export const cosh = builtins.cosh
/**
 * @since 0.0.1
 * @category expressions
 */
export const countLeadingZeros = builtins.countLeadingZeros
/**
 * @since 0.0.1
 * @category expressions
 */
export const countOneBits = builtins.countOneBits
/**
 * @since 0.0.1
 * @category expressions
 */
export const countTrailingZeros = builtins.countTrailingZeros
/**
 * @since 0.0.1
 * @category expressions
 */
export const cross = builtins.cross
/**
 * @since 0.0.1
 * @category expressions
 */
export const degrees = builtins.degrees
/**
 * @since 0.0.1
 * @category expressions
 */
export const determinant = builtins.determinant
/**
 * @since 0.0.1
 * @category expressions
 */
export const distance = builtins.distance
/**
 * @since 0.0.1
 * @category expressions
 */
export const dot = builtins.dot
/**
 * @since 0.0.1
 * @category expressions
 */
export const exp = builtins.exp
/**
 * @since 0.0.1
 * @category expressions
 */
export const exp2 = builtins.exp2
/**
 * @since 0.0.1
 * @category expressions
 */
export const extractBits = builtins.extractBits
/**
 * @since 0.0.1
 * @category expressions
 */
export const firstLeadingBit = builtins.firstLeadingBit
/**
 * @since 0.0.1
 * @category expressions
 */
export const firstTrailingBit = builtins.firstTrailingBit
/**
 * @since 0.0.1
 * @category expressions
 */
export const floor = builtins.floor
/**
 * @since 0.0.1
 * @category expressions
 */
export const fma = builtins.fma
/**
 * @since 0.0.1
 * @category expressions
 */
export const fract = builtins.fract
/**
 * @since 0.0.1
 * @category expressions
 */
export const insertBits = builtins.insertBits
/**
 * @since 0.0.1
 * @category expressions
 */
export const inverseSqrt = builtins.inverseSqrt
/**
 * @since 0.0.1
 * @category expressions
 */
export const length = builtins.length
/**
 * @since 0.0.1
 * @category expressions
 */
export const log = builtins.log
/**
 * @since 0.0.1
 * @category expressions
 */
export const log2 = builtins.log2
/**
 * @since 0.0.1
 * @category expressions
 */
export const max = builtins.max
/**
 * @since 0.0.1
 * @category expressions
 */
export const min = builtins.min
/**
 * @since 0.0.1
 * @category expressions
 */
export const mix = builtins.mix
/**
 * @since 0.0.1
 * @category expressions
 */
export const normalize = builtins.normalize
/**
 * @since 0.0.1
 * @category expressions
 */
export const pack2x16float = builtins.pack2x16float
/**
 * @since 0.0.1
 * @category expressions
 */
export const pack4x8unorm = builtins.pack4x8unorm
/**
 * @since 0.0.1
 * @category expressions
 */
export const pow = builtins.pow
/**
 * @since 0.0.1
 * @category expressions
 */
export const radians = builtins.radians
/**
 * @since 0.0.1
 * @category expressions
 */
export const reflect = builtins.reflect
/**
 * @since 0.0.1
 * @category expressions
 */
export const reverseBits = builtins.reverseBits
/**
 * @since 0.0.1
 * @category expressions
 */
export const round = builtins.round
/**
 * @since 0.0.1
 * @category expressions
 */
export const saturate = builtins.saturate
/**
 * `select(ifFalse, ifTrue, cond)`.
 *
 * @since 0.0.1
 * @category expressions
 */
export const select = builtins.select
/**
 * @since 0.0.1
 * @category expressions
 */
export const sign = builtins.sign
/**
 * @since 0.0.1
 * @category expressions
 */
export const sin = builtins.sin
/**
 * @since 0.0.1
 * @category expressions
 */
export const sinh = builtins.sinh
/**
 * @since 0.0.1
 * @category expressions
 */
export const smoothstep = builtins.smoothstep
/**
 * @since 0.0.1
 * @category expressions
 */
export const sqrt = builtins.sqrt
/**
 * @since 0.0.1
 * @category expressions
 */
export const step = builtins.step
/**
 * @since 0.0.1
 * @category expressions
 */
export const tan = builtins.tan
/**
 * @since 0.0.1
 * @category expressions
 */
export const tanh = builtins.tanh
/**
 * @since 0.0.1
 * @category expressions
 */
export const transpose = builtins.transpose
/**
 * @since 0.0.1
 * @category expressions
 */
export const trunc = builtins.trunc
/**
 * @since 0.0.1
 * @category expressions
 */
export const unpack2x16float = builtins.unpack2x16float
/**
 * @since 0.0.1
 * @category expressions
 */
export const unpack4x8unorm = builtins.unpack4x8unorm

// ---------------------------------------------------------------------------
// Atomics and synchronisation
// ---------------------------------------------------------------------------

/**
 * `atomicLoad(&target)`.
 *
 * @since 0.0.1
 * @category atomics
 */
export const atomicLoad = builtins.atomicLoad
/**
 * `atomicAdd(&target, value)`, giving the old value. Evaluate it for its
 * effect alone with `exec`.
 *
 * @since 0.0.1
 * @category atomics
 */
export const atomicAdd = builtins.atomicAdd
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicSub = builtins.atomicSub
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicMax = builtins.atomicMax
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicMin = builtins.atomicMin
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicAnd = builtins.atomicAnd
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicOr = builtins.atomicOr
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicXor = builtins.atomicXor
/**
 * @since 0.0.1
 * @category atomics
 */
export const atomicExchange = builtins.atomicExchange
/**
 * `atomicStore(&target, value);`.
 *
 * @since 0.0.1
 * @category atomics
 */
export const atomicStore = block.atomicStore
/**
 * `let name = atomicCompareExchangeWeak(&target, compare, value);`, giving
 * `oldValue` and `exchanged`. It may fail spuriously, so callers loop.
 *
 * @since 0.0.1
 * @category atomics
 */
export const atomicCompareExchangeWeak = block.atomicCompareExchangeWeak
/**
 * `workgroupBarrier();`: every invocation in the workgroup waits here, and
 * sees the others' workgroup memory writes.
 *
 * @since 0.0.1
 * @category atomics
 */
export const workgroupBarrier = block.workgroupBarrier
/**
 * `storageBarrier();`: as `workgroupBarrier`, for storage buffer writes.
 *
 * @since 0.0.1
 * @category atomics
 */
export const storageBarrier = block.storageBarrier
/**
 * `textureBarrier();`: as `workgroupBarrier`, for storage texture writes.
 *
 * @since 0.0.1
 * @category atomics
 */
export const textureBarrier = block.textureBarrier
/**
 * `workgroupUniformLoad(&x)`: a workgroup variable's value, the same in
 * every invocation, after an implied barrier.
 *
 * @since 0.0.1
 * @category atomics
 */
export const workgroupUniformLoad = builtins.workgroupUniformLoad

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

/**
 * The block statements are appended to. Function and entry point bodies
 * provide it.
 *
 * @since 0.0.1
 * @category statements
 */
export const Block = block.Block

/**
 * The service a body's statements need.
 *
 * @since 0.0.1
 * @category statements
 */
export type Block = block.Block

/**
 * A body: a generator function using statements, a function giving an
 * Effect or a value, or an Effect.
 *
 * @since 0.0.1
 * @category statements
 */
export type Body<A = void> = block.Body<A>

export {
  /**
   * `let name = value;`: the value, named, so it is worked out once.
   *
   * @since 0.0.1
   * @category statements
   */
  declareLet as let,
  /**
   * `var name = value;`, or a zeroed `var name: T;` given a type.
   *
   * @since 0.0.1
   * @category statements
   */
  declareVar as var,
  /**
   * `if cond { … } else { … }`.
   *
   * @since 0.0.1
   * @category statements
   */
  ifThen as if,
  /**
   * `switch selector { … }`, with a `default` clause.
   *
   * @since 0.0.1
   * @category statements
   */
  switchOn as switch,
  /**
   * `for (var i = from; i < to; i++) { … }`, or stepping by `options.step`.
   *
   * @since 0.0.1
   * @category statements
   */
  forRange as for,
  /**
   * `while cond { … }`.
   *
   * @since 0.0.1
   * @category statements
   */
  whileLoop as while,
  /**
   * `break;`.
   *
   * @since 0.0.1
   * @category statements
   */
  breakLoop as break,
  /**
   * `continue;`.
   *
   * @since 0.0.1
   * @category statements
   */
  continueLoop as continue,
  /**
   * `return value;`, or `return;`.
   *
   * @since 0.0.1
   * @category statements
   */
  returnValue as return
} from "./internal/builder/block.ts"

/**
 * `target = value;`.
 *
 * @since 0.0.1
 * @category statements
 */
export const assign = block.assign

/**
 * `target += value;` and the other compound assignments.
 *
 * @since 0.0.1
 * @category statements
 */
export const compound = block.compound

/**
 * `target++;`.
 *
 * @since 0.0.1
 * @category statements
 */
export const increment = block.increment

/**
 * `target--;`.
 *
 * @since 0.0.1
 * @category statements
 */
export const decrement = block.decrement

/**
 * `loop { … }`, left with `break` or `return`.
 *
 * @since 0.0.1
 * @category statements
 */
export const loop = block.loop

/**
 * Evaluates a call for its effect, such as an atomic whose old value isn't
 * needed.
 *
 * @since 0.0.1
 * @category statements
 */
export const exec = block.exec

/**
 * A boolean literal or expression as an expression.
 *
 * @since 0.0.1
 * @category statements
 */
export const truth = block.truth

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

/**
 * `const NAME = value;` at module scope.
 *
 * @since 0.0.1
 * @category declarations
 */
export const constant = decl.constant

/**
 * `override NAME: T = value;`, set when the pipeline is created.
 *
 * @since 0.0.1
 * @category declarations
 */
export const override = decl.override

/**
 * `var<workgroup> name: T;`: memory a compute workgroup shares.
 *
 * @since 0.0.1
 * @category declarations
 */
export const workgroup = decl.workgroup

/**
 * `var<private> name: T;`: memory private to each invocation.
 *
 * @since 0.0.1
 * @category declarations
 */
export const privateVar = decl.privateVar

/**
 * A uniform buffer binding holding a `T`.
 *
 * @since 0.0.1
 * @category declarations
 */
export const uniform = decl.uniform

/**
 * A storage buffer binding holding a `T`, read-only unless `"read_write"`.
 *
 * @since 0.0.1
 * @category declarations
 */
export const storage = decl.storage

/**
 * A bind group: each resource takes the next binding slot, in order, and is
 * declared under its key; `$` gives an expression for each.
 *
 * @since 0.0.1
 * @category declarations
 */
export const group = decl.group

/**
 * @since 0.0.1
 * @category declarations
 */
export type Group<R extends Record<string, decl.Resource>> = decl.Group<R>

/**
 * What a function returning nothing returns: `fn(name, params, nothing, body)`.
 *
 * @since 0.0.1
 * @category declarations
 */
export const nothing = core.nothing

/**
 * @since 0.0.1
 * @category declarations
 */
export type Nothing = core.Nothing

/**
 * A function: call it to get an expression, or a statement when it returns
 * `nothing`.
 *
 * @since 0.0.1
 * @category declarations
 */
export const fn = decl.fn

/**
 * @since 0.0.1
 * @category declarations
 */
export type Fn<P extends decl.Params, R extends WType | Nothing> = decl.Fn<P, R>

/**
 * A compute entry point, with its workgroup size and the built-in inputs it
 * reads.
 *
 * @since 0.0.1
 * @category declarations
 */
export const compute = decl.compute

/**
 * @since 0.0.1
 * @category declarations
 */
export type Entry = decl.Entry

// ---------------------------------------------------------------------------
// Linking
// ---------------------------------------------------------------------------

/**
 * Links a module from its entry points: only what they reach, each
 * declaration once and after what it refers to.
 *
 * @since 0.0.1
 * @category linking
 */
export const compile = link.compile

/**
 * @since 0.0.1
 * @category linking
 */
export type Linked = link.Linked

/**
 * A linked module as WGSL source.
 *
 * @since 0.0.1
 * @category linking
 */
export const print = link.print
