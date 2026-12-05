// Emits one WGSL module per kernel, specialised on its dtypes and shapes:
// a backend caches pipelines by the plan's source.
import * as Builder from "../../Builder.ts"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as R from "effect/Record"
import * as Schema from "effect/Schema"
import * as Philox from "../../Philox.ts"
import { type Kernel, type Spec, workgroupSize } from "./model.ts"

/** A kernel no WGSL module here can run. */
export class UnsupportedKernel extends Schema.TaggedError<
  UnsupportedKernel,
  { readonly UnsupportedKernel: unique symbol }
>()("UnsupportedKernel", { kernel: Schema.String, reason: Schema.String }) {
  override get message(): string {
    return `${this.kernel}: ${this.reason}`
  }
}

// The builder types expressions by their WGSL type; kernels pick that type
// from dtypes at run time, so they use the builder untyped.
type E = any
const W: E = Builder

type Scalar = "f32" | "i32" | "u32"

export const size = (shape: ReadonlyArray<number>) => Arr.reduce(shape, 1, (a, b) => a * b)

// `Arr.range` is never empty, so dimensions are counted here.
const dims = (rank: number): ReadonlyArray<number> => (rank === 0 ? [] : Arr.range(0, rank - 1))

const strides = (shape: ReadonlyArray<number>): ReadonlyArray<number> =>
  Arr.map(shape, (_, d) => size(Arr.drop(shape, d + 1)))

const wgslType = (s: Scalar): Builder.WType => (s === "f32" ? W.f32 : s === "i32" ? W.i32 : W.u32)

const construct = (s: Scalar): ((x: E) => E) => (s === "f32" ? W.f32 : s === "i32" ? W.i32 : W.u32)

const convert = (x: E, from: Scalar, to: Scalar): E => (from === to ? x : construct(to)(x))

export const unsupported = (kernel: string, reason: string) => new UnsupportedKernel({ kernel, reason })

const scalarOf = (kernel: string, dtype: string): Effect.Effect<Scalar, UnsupportedKernel> =>
  dtype === "f32" || dtype === "i32" || dtype === "u32"
    ? Effect.succeed(dtype)
    : Effect.fail(unsupported(kernel, `WebGPU kernels take f32, i32 and u32 inputs, not ${dtype}`))

/** The flat index into `input` of output element `i`, broadcasting as NumPy does. */
const broadcastIndex = (i: E, out: ReadonlyArray<number>, input: ReadonlyArray<number>): E => {
  if (out.length === input.length && Arr.every(out, (n, d) => n === input[d])) {
    return i
  }
  const outStrides = strides(out)
  const inStrides = strides(input)
  const offset = out.length - input.length
  return Arr.reduce(dims(out.length), W.u32(0), (index, d) => {
    const dim = d - offset
    if (dim < 0 || input[dim] === 1 || out[d] === 1) {
      return index
    }
    return index.add(i.div(outStrides[d]).rem(out[d]).mul(inStrides[dim]))
  })
}

/** The flat input index of the first element of output element `o`'s run along `axis`. */
const runBase = (o: E, shape: ReadonlyArray<number>, axis: number): E => {
  const inStrides = strides(shape)
  const rest = Arr.filter(dims(shape.length), (d) => d !== axis)
  const restShape = Arr.map(rest, (d) => shape[d])
  const restStrides = strides(restShape)
  return Arr.reduce(rest, W.u32(0), (index, d, k) =>
    index.add(o.div(restStrides[k]).rem(restShape[k]).mul(inStrides[d]))
  )
}

export interface Emitted {
  readonly entry: Builder.Entry
  readonly invocations: number
  readonly uniform: Option.Option<Uint32Array<ArrayBuffer>>
}

const entry = (name: string, invocations: number, body: (i: E) => E): Builder.Entry =>
  W.compute(
    name,
    { workgroupSize, builtins: { gid: "global_invocation_id", groups: "num_workgroups" } },
    function* ({ gid, groups }: E) {
      const i = yield* W.let("i", gid.y.mul(groups.x.mul(workgroupSize)).add(gid.x))
      yield* W.if(i.lt(invocations), () => body(i))
    }
  )

const outputs = (types: ReadonlyArray<Scalar>, out: Builder.WType) =>
  W.group(
    0,
    R.fromEntries([
      ...Arr.map(types, (t, k) => [`input${k}`, W.storage(W.array(wgslType(t)))] as const),
      ["output", W.storage(W.array(out), "read_write")] as const
    ])
  )

const BYTES = [0, 1, 2, 3] as const

/**
 * An elementwise kernel. Numeric outputs write one element per invocation;
 * bool outputs pack four bytes into each u32 word, so one invocation writes
 * a word.
 */
const elementwise = (
  name: string,
  types: ReadonlyArray<Scalar>,
  output: Spec,
  value: (read: (k: number) => E) => E,
  inShapes: ReadonlyArray<ReadonlyArray<number>>
): Effect.Effect<Emitted, UnsupportedKernel> =>
  Effect.gen(function* () {
    const n = size(output.shape)
    const isBool = output.dtype === "bool"
    const outType = isBool ? undefined : yield* scalarOf(name, output.dtype)
    const io = outputs(types, isBool ? W.u32 : wgslType(outType ?? "f32"))
    const read = Arr.map(
      types,
      (_, k) => (i: E) => io.$[`input${k}`].at(broadcastIndex(i, output.shape, inShapes[k] ?? []))
    )
    const element = W.fn("element", [["i", W.u32]], isBool ? W.bool : wgslType(outType ?? "f32"), (i: E) =>
      value((k) => read[k]?.(i))
    )
    const out = io.$.output
    if (!isBool) {
      return {
        entry: entry(name, n, (i) => W.assign(out.at(i), element(i))),
        invocations: n,
        uniform: Option.none()
      }
    }
    const words = Math.ceil(n / 4)
    return {
      entry: entry(name, words, function* (w: E) {
        const word = yield* W.var("word", W.u32(0))
        yield* Effect.forEach(
          BYTES,
          (j): Effect.Effect<void, Builder.BuilderError, Builder.Block> =>
            W.if(w.mul(4).add(j).lt(n), function* () {
              yield* W.compound(word, "|=", W.select(W.u32(0), W.u32(1), element(w.mul(4).add(j))).shl(8 * j))
            }),
          { concurrency: 1 }
        )
        yield* W.assign(out.at(w), word)
      }),
      invocations: words,
      uniform: Option.none()
    }
  })

const expm1 = (x: E): E => W.select(W.exp(x).sub(1), x.add(x.mul(x).mul(0.5)), W.abs(x).lt(1e-5))

const log1p = (x: E): E => {
  const u = W.f32(1).add(x)
  return W.select(W.log(u).mul(x).div(u.sub(1)), x, u.eq(1))
}

const floatUnary: Readonly<Record<string, (x: E) => E>> = {
  exp: W.exp,
  expm1,
  log: W.log,
  log1p,
  log2: W.log2,
  log10: (x) => W.log2(x).mul(Math.LOG10E / Math.LOG2E),
  sqrt: W.sqrt,
  sin: W.sin,
  cos: W.cos,
  tan: W.tan,
  tanh: W.tanh,
  floor: W.floor,
  ceil: W.ceil,
  rint: W.round
}

// Type-preserving ops work in the input's type; the rest in the output's float.
const unaryValue = (op: string, t: Scalar, out: Scalar): Option.Option<(x: E) => E> =>
  Match.value(op).pipe(
    Match.when("negative", () => Option.some((x: E) => (t === "u32" ? W.u32(0).sub(x) : x.neg()))),
    Match.when("absolute", () => Option.some((x: E) => (t === "u32" ? x : W.abs(x)))),
    Match.when("square", () => Option.some((x: E) => x.mul(x))),
    Match.orElse(() => Option.map(Option.fromUndefinedOr(floatUnary[op]), (f) => (x: E) => f(convert(x, t, out))))
  )

const ipow = (t: "i32" | "u32") =>
  W.fn(
    `pow_${t}`,
    [
      ["base", wgslType(t)],
      ["exponent", wgslType(t)]
    ],
    wgslType(t),
    function* (base: E, exponent: E) {
      const result = yield* W.var("result", construct(t)(1))
      const b = yield* W.var("b", base)
      const e = yield* W.var("e", exponent)
      yield* W.if(t === "i32" ? e.lt(0) : W.truth(false), function* () {
        yield* W.return(construct(t)(0))
      })
      yield* W.while(e.gt(0), function* () {
        yield* W.if(e.and(1).eq(1), function* () {
          yield* W.compound(result, "*=", b)
        })
        yield* W.compound(b, "*=", b)
        yield* W.compound(e, ">>=", 1)
      })
      return result
    }
  )

const powers = { i32: ipow("i32"), u32: ipow("u32") }

const comparisons: Readonly<Record<string, (a: E, b: E) => E>> = {
  equal: (a, b) => a.eq(b),
  notEqual: (a, b) => a.ne(b),
  less: (a, b) => a.lt(b),
  lessEqual: (a, b) => a.le(b),
  greater: (a, b) => a.gt(b),
  greaterEqual: (a, b) => a.ge(b)
}

const promote = (a: Scalar, b: Scalar): Scalar =>
  a === "f32" || b === "f32" ? "f32" : a === "i32" || b === "i32" ? "i32" : "u32"

const binaryValue = (op: string, t: Scalar): Option.Option<(a: E, b: E) => E> =>
  Match.value(op).pipe(
    Match.when("add", () => Option.some((a: E, b: E) => a.add(b))),
    Match.when("subtract", () => Option.some((a: E, b: E) => a.sub(b))),
    Match.when("multiply", () => Option.some((a: E, b: E) => a.mul(b))),
    Match.when("divide", () => Option.some((a: E, b: E) => a.div(b))),
    Match.when("minimum", () => Option.some((a: E, b: E) => W.min(a, b))),
    Match.when("maximum", () => Option.some((a: E, b: E) => W.max(a, b))),
    Match.when("power", () => Option.some(t === "f32" ? (a: E, b: E) => W.pow(a, b) : (a: E, b: E) => powers[t](a, b))),
    Match.orElse(() => Option.none())
  )

const unary = (kernel: Kernel & { _tag: "Unary" }, input: Spec, output: Spec) =>
  Effect.gen(function* () {
    const t = yield* scalarOf("Unary", input.dtype)
    const out = yield* scalarOf("Unary", output.dtype)
    const f = yield* Effect.mapError(Effect.fromOption(unaryValue(kernel.op, t, out)), () =>
      unsupported("Unary", `no ${kernel.op}`)
    )
    return yield* elementwise(`unary_${kernel.op}`, [t], output, (read) => f(read(0)), [input.shape])
  })

const binary = (kernel: Kernel & { _tag: "Binary" }, a: Spec, b: Spec, output: Spec) =>
  Effect.gen(function* () {
    const ta = yield* scalarOf("Binary", a.dtype)
    const tb = yield* scalarOf("Binary", b.dtype)
    const compare = comparisons[kernel.op]
    const work = compare === undefined ? yield* scalarOf("Binary", output.dtype) : promote(ta, tb)
    const f =
      compare ??
      (yield* Effect.mapError(Effect.fromOption(binaryValue(kernel.op, work)), () =>
        unsupported("Binary", `no ${kernel.op}`)
      ))
    return yield* elementwise(
      `binary_${kernel.op}`,
      [ta, tb],
      output,
      (read) => f(convert(read(0), ta, work), convert(read(1), tb, work)),
      [a.shape, b.shape]
    )
  })

const normaliseAxis = (kernel: string, axis: Option.Option<number>, rank: number) =>
  Option.match(axis, {
    onNone: () => Effect.succeedNone,
    onSome: (d) =>
      d >= -rank && d < rank
        ? Effect.succeedSome(d < 0 ? d + rank : d)
        : Effect.fail(unsupported(kernel, `axis ${d} is out of range for rank ${rank}`))
  })

/** Each run is the elements along the axis, or the whole array without one. */
const runs = (shape: ReadonlyArray<number>, axis: Option.Option<number>) =>
  Option.match(axis, {
    onNone: () => ({ count: 1, extent: size(shape), stride: 1, base: (_: E): E => W.u32(0) }),
    onSome: (d) => ({
      count: size(shape) / Math.max(1, shape[d] ?? 1),
      extent: shape[d] ?? 0,
      stride: strides(shape)[d] ?? 1,
      base: (o: E): E => runBase(o, shape, d)
    })
  })

const reduce = (kernel: Kernel & { _tag: "Reduce" }, input: Spec, output: Spec) =>
  Effect.gen(function* () {
    const t = yield* scalarOf("Reduce", input.dtype)
    const out = yield* scalarOf("Reduce", output.dtype)
    const axis = yield* normaliseAxis("Reduce", Option.fromUndefinedOr(kernel.axis), input.shape.length)
    const run = runs(input.shape, axis)
    const count = size(input.shape) === 0 && Option.isNone(axis) ? 1 : run.count
    const isArg = kernel.op === "argmin" || kernel.op === "argmax"
    if (run.extent === 0 && kernel.op !== "sum" && kernel.op !== "prod") {
      return yield* unsupported("Reduce", `${kernel.op} of an empty axis`)
    }
    const io = outputs([t], wgslType(out))
    const { input0, output: result } = io.$
    const better = (x: E, best: E): E => (kernel.op === "min" || kernel.op === "argmin" ? x.lt(best) : x.gt(best))
    const emitted: Emitted = {
      entry: entry(`reduce_${kernel.op}`, count, function* (o: E) {
        const base = yield* W.let("base", run.base(o))
        const at = (k: E): E => input0.at(base.add(k.mul(run.stride)))
        const element = (k: E): E => convert(at(k), t, isArg ? t : out)
        if (kernel.op === "sum" || kernel.op === "prod") {
          const acc = yield* W.var("acc", construct(out)(kernel.op === "sum" ? 0 : 1))
          yield* W.for("k", 0, run.extent, function* (k: E) {
            yield* W.compound(acc, kernel.op === "sum" ? "+=" : "*=", element(k))
          })
          yield* W.assign(result.at(o), acc)
        } else {
          const best = yield* W.var("best", element(W.u32(0)))
          const index = yield* W.var("index", W.u32(0))
          yield* W.for("k", 1, run.extent, function* (k: E) {
            yield* W.if(better(element(k), best), function* () {
              yield* W.assign(best, element(k))
              yield* W.assign(index, k)
            })
          })
          yield* W.assign(result.at(o), isArg ? W.i32(index) : best)
        }
      }),
      invocations: count,
      uniform: Option.none()
    }
    return emitted
  })

const scan = (kernel: Kernel & { _tag: "Scan" }, input: Spec, output: Spec) =>
  Effect.gen(function* () {
    const t = yield* scalarOf("Scan", input.dtype)
    const out = yield* scalarOf("Scan", output.dtype)
    const axis = yield* normaliseAxis("Scan", Option.fromUndefinedOr(kernel.axis), input.shape.length)
    const run = runs(input.shape, axis)
    const io = outputs([t], wgslType(out))
    const { input0, output: result } = io.$
    const emitted: Emitted = {
      entry: entry(`scan_${kernel.op}`, run.count, function* (o: E) {
        const base = yield* W.let("base", run.base(o))
        const acc = yield* W.var("acc", construct(out)(0))
        yield* W.for("k", 0, run.extent, function* (k: E) {
          const at = yield* W.let("at", base.add(k.mul(run.stride)))
          yield* W.compound(acc, "+=", convert(input0.at(at), t, out))
          yield* W.assign(result.at(at), acc)
        })
      }),
      invocations: run.extent === 0 ? 0 : run.count,
      uniform: Option.none()
    }
    return emitted
  })

const histogram = (kernel: Kernel & { _tag: "Histogram" }, input: Spec) =>
  Effect.gen(function* () {
    const t = yield* scalarOf("Histogram", input.dtype)
    if (!(kernel.max > kernel.min) || !Number.isInteger(kernel.bins) || kernel.bins < 1) {
      return yield* unsupported("Histogram", "needs whole bins ≥ 1 and max > min")
    }
    const io = outputs([t], W.atomic(W.u32))
    const { input0, output: counts } = io.$
    const n = size(input.shape)
    const scale = kernel.bins / (kernel.max - kernel.min)
    const emitted: Emitted = {
      entry: entry("histogram", n, function* (i: E) {
        const x = yield* W.let("x", convert(input0.at(i), t, "f32"))
        yield* W.if(x.ge(kernel.min).and(x.le(kernel.max)), function* () {
          const bin = yield* W.let("bin", W.min(W.u32(W.floor(x.sub(kernel.min).mul(scale))), kernel.bins - 1))
          yield* W.exec(W.atomicAdd(counts.at(bin), 1))
        })
      }),
      invocations: n,
      uniform: Option.none()
    }
    return emitted
  })

const arityError = (kernel: Kernel, k: number, given: number) =>
  unsupported(kernel._tag, `takes ${k} inputs, given ${given}`)

const one = (kernel: Kernel, specs: ReadonlyArray<Spec>) =>
  Arr.match(specs, {
    onEmpty: () => Effect.fail(arityError(kernel, 1, 0)),
    onNonEmpty: ([a, ...rest]) =>
      Arr.isReadonlyArrayEmpty(rest) ? Effect.succeed(a) : Effect.fail(arityError(kernel, 1, specs.length))
  })

const two = (kernel: Kernel, specs: ReadonlyArray<Spec>) =>
  Arr.match(specs, {
    onEmpty: () => Effect.fail(arityError(kernel, 2, 0)),
    onNonEmpty: ([a, ...rest]) =>
      Arr.match(rest, {
        onEmpty: () => Effect.fail(arityError(kernel, 2, 1)),
        onNonEmpty: ([b, ...more]) =>
          Arr.isReadonlyArrayEmpty(more)
            ? Effect.succeed([a, b] as const)
            : Effect.fail(arityError(kernel, 2, specs.length))
      })
  })

/** The 64-bit key and stream of a Philox kernel, as effect-ext's `Kernel.philoxWords` gives them. */
export interface PhiloxWords {
  readonly k0: number
  readonly k1: number
  readonly stream: number
}

const philox = (kernel: Extract<Kernel, { _tag: "Philox" }>, words: Option.Option<PhiloxWords>) => {
  const count = size(kernel.shape)
  const [b, c] = kernel.keys
  return kernel.dtype === "f64"
    ? Effect.fail(unsupported("Philox", "WebGPU has no f64"))
    : Option.match(words, {
        onNone: () => Effect.fail(unsupported("Philox", "needs its key words (Kernel.philoxWords)")),
        onSome: ({ k0, k1, stream }): Effect.Effect<Emitted> =>
          Effect.succeed({
            entry: kernel.dtype === "u32" ? Philox.u32 : Philox.f32,
            invocations: count,
            uniform: Option.some(new Uint32Array([k0, k1, stream, b, c, count]))
          })
      })
}

/** The kernel's entry point, and the invocations it needs. */
export const emit = (
  kernel: Kernel,
  specs: ReadonlyArray<Spec>,
  output: Spec,
  words: Option.Option<PhiloxWords>
): Effect.Effect<Emitted, UnsupportedKernel> =>
  Match.value(kernel).pipe(
    Match.discriminatorsExhaustive("_tag")({
      Unary: (k) => Effect.flatMap(one(k, specs), (a) => unary(k, a, output)),
      Binary: (k) => Effect.flatMap(two(k, specs), ([a, b]) => binary(k, a, b, output)),
      Reduce: (k) => Effect.flatMap(one(k, specs), (a) => reduce(k, a, output)),
      Scan: (k) => Effect.flatMap(one(k, specs), (a) => scan(k, a, output)),
      Histogram: (k) => Effect.flatMap(one(k, specs), (a) => histogram(k, a)),
      Philox: (k) => (Arr.isReadonlyArrayEmpty(specs) ? philox(k, words) : Effect.fail(arityError(k, 0, specs.length)))
    })
  )
