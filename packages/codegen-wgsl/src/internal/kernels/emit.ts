// Emits one WGSL module per kernel, specialised on its dtypes and shapes:
// a backend caches pipelines by the plan's source.
import * as Builder from "../../Builder.ts"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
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
const currentBuilder: E = Builder

type Scalar = "f32" | "i32" | "u32"

export const size = (shape: ReadonlyArray<number>) => Array.reduce(shape, 1, (total, second) => total * second)

// `Arr.range` is never empty, so dimensions are counted here.
const dims = (rank: number): ReadonlyArray<number> => (rank === 0 ? [] : Array.range(0, rank - 1))

const strides = (shape: ReadonlyArray<number>): ReadonlyArray<number> =>
  Array.map(shape, (_, index) => size(Array.drop(shape, index + 1)))

const wgslType = (scalar: Scalar): Builder.WType =>
  scalar === "f32" ? currentBuilder.f32 : scalar === "i32" ? currentBuilder.i32 : currentBuilder.u32

const construct = (scalar: Scalar): ((x: E) => E) =>
  scalar === "f32" ? currentBuilder.f32 : scalar === "i32" ? currentBuilder.i32 : currentBuilder.u32

const convert = (item: E, from: Scalar, to: Scalar): E => (from === to ? item : construct(to)(item))

export const unsupported = (kernel: string, reason: string) => new UnsupportedKernel({ kernel, reason })

const scalarOf = (kernel: string, dtype: string): Effect.Effect<Scalar, UnsupportedKernel> =>
  dtype === "f32" || dtype === "i32" || dtype === "u32"
    ? Effect.succeed(dtype)
    : Effect.fail(unsupported(kernel, `WebGPU kernels take f32, i32 and u32 inputs, not ${dtype}`))

/** The flat index into `input` of output element `i`, broadcasting as NumPy does. */
const broadcastIndex = (item: E, out: ReadonlyArray<number>, input: ReadonlyArray<number>): E => {
  if (out.length === input.length && Array.every(out, (count, index) => count === input[index])) {
    return item
  }
  const outStrides = strides(out)
  const inStrides = strides(input)
  const offset = out.length - input.length
  return Array.reduce(dims(out.length), currentBuilder.u32(0), (index, delta) => {
    const dim = delta - offset
    if (dim < 0 || input[dim] === 1 || out[delta] === 1) {
      return index
    }
    return index.add(item.div(outStrides[delta]).rem(out[delta]).mul(inStrides[dim]))
  })
}

/** The flat input index of the first element of output element `options`'s run along `axis`. */
const runBase = (options: E, shape: ReadonlyArray<number>, axis: number): E => {
  const inStrides = strides(shape)
  const rest = Array.filter(dims(shape.length), (dim) => dim !== axis)
  const restShape = Array.map(rest, (delta) => shape[delta])
  const restStrides = strides(restShape)
  return Array.reduce(rest, currentBuilder.u32(0), (index, delta, position) =>
    index.add(options.div(restStrides[position]).rem(restShape[position]).mul(inStrides[delta]))
  )
}

export interface Emitted {
  readonly entry: Builder.Entry
  readonly invocations: number
  readonly uniform: Option.Option<Uint32Array<ArrayBuffer>>
}

const entry = (name: string, invocations: number, body: (i: E) => E): Builder.Entry =>
  currentBuilder.compute(
    name,
    { workgroupSize, builtins: { gid: "global_invocation_id", groups: "num_workgroups" } },
    function* ({ gid, groups }: E) {
      const letResult = yield* currentBuilder.let("i", gid.y.mul(groups.x.mul(workgroupSize)).add(gid.x))
      yield* currentBuilder.if(letResult.lt(invocations), () => body(letResult))
    }
  )

const outputs = (types: ReadonlyArray<Scalar>, out: Builder.WType) =>
  currentBuilder.group(
    0,
    Record.fromEntries([
      ...Array.map(
        types,
        (type, index) => [`input${index}`, currentBuilder.storage(currentBuilder.array(wgslType(type)))] as const
      ),
      ["output", currentBuilder.storage(currentBuilder.array(out), "read_write")] as const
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
    const count = size(output.shape)
    const isBool = output.dtype === "bool"
    const outType = isBool ? undefined : yield* scalarOf(name, output.dtype)

    const io = outputs(types, isBool ? currentBuilder.u32 : wgslType(outType ?? "f32"))
    const read = Array.map(
      types,
      (_, index) => (item: E) => io.$[`input${index}`].at(broadcastIndex(item, output.shape, inShapes[index] ?? []))
    )
    const element = currentBuilder.fn(
      "element",
      [["i", currentBuilder.u32]],
      isBool ? currentBuilder.bool : wgslType(outType ?? "f32"),
      (item: E) => value((position) => read[position]?.(item))
    )
    const out = io.$.output
    if (!isBool) {
      return {
        entry: entry(name, count, (item) => currentBuilder.assign(out.at(item), element(item))),
        invocations: count,
        uniform: Option.none()
      }
    }
    const words = Math.ceil(count / 4)
    return {
      entry: entry(name, words, function* (writer: E) {
        const word = yield* currentBuilder.var("word", currentBuilder.u32(0))
        yield* Effect.forEach(
          BYTES,
          (byte): Effect.Effect<void, Builder.BuilderError, Builder.Block> =>
            currentBuilder.if(writer.mul(4).add(byte).lt(count), function* () {
              yield* currentBuilder.compound(
                word,
                "|=",
                currentBuilder
                  .select(currentBuilder.u32(0), currentBuilder.u32(1), element(writer.mul(4).add(byte)))
                  .shl(8 * byte)
              )
            }),
          { concurrency: 1 }
        )
        yield* currentBuilder.assign(out.at(writer), word)
      }),
      invocations: words,
      uniform: Option.none()
    }
  })

const expm1 = (item: E): E =>
  currentBuilder.select(
    currentBuilder.exp(item).sub(1),
    item.add(item.mul(item).mul(0.5)),
    currentBuilder.abs(item).lt(1e-5)
  )

const log1p = (item: E): E => {
  const addResult = currentBuilder.f32(1).add(item)
  return currentBuilder.select(currentBuilder.log(addResult).mul(item).div(addResult.sub(1)), item, addResult.eq(1))
}

const floatUnary: Readonly<Record<string, (x: E) => E>> = {
  exp: currentBuilder.exp,
  expm1,
  log: currentBuilder.log,
  log1p,
  log2: currentBuilder.log2,
  log10: (item) => currentBuilder.log2(item).mul(Math.LOG10E / Math.LOG2E),
  sqrt: currentBuilder.sqrt,
  sin: currentBuilder.sin,
  cos: currentBuilder.cos,
  tan: currentBuilder.tan,
  tanh: currentBuilder.tanh,
  floor: currentBuilder.floor,
  ceil: currentBuilder.ceil,
  rint: currentBuilder.round
}

// Type-preserving ops work in the input's type; the rest in the output's float.
const unaryValue = (op: string, scalar: Scalar, out: Scalar): Option.Option<(x: E) => E> =>
  Match.value(op).pipe(
    Match.when("negative", () =>
      Option.some((item: E) => (scalar === "u32" ? currentBuilder.u32(0).sub(item) : item.neg()))
    ),
    Match.when("absolute", () => Option.some((item: E) => (scalar === "u32" ? item : currentBuilder.abs(item)))),
    Match.when("square", () => Option.some((item: E) => item.mul(item))),
    Match.orElse(() =>
      Option.map(
        Option.fromUndefinedOr(floatUnary[op]),
        (transform) => (item: E) => transform(convert(item, scalar, out))
      )
    )
  )

const ipow = (text: "i32" | "u32") =>
  currentBuilder.fn(
    `pow_${text}`,
    [
      ["base", wgslType(text)],
      ["exponent", wgslType(text)]
    ],
    wgslType(text),
    function* (base: E, exponent: E) {
      const result = yield* currentBuilder.var("result", construct(text)(1))
      const firstVarResult = yield* currentBuilder.var("b", base)
      const secondVarResult = yield* currentBuilder.var("e", exponent)
      yield* currentBuilder.if(text === "i32" ? secondVarResult.lt(0) : currentBuilder.truth(false), function* () {
        yield* currentBuilder.return(construct(text)(0))
      })
      yield* currentBuilder.while(secondVarResult.gt(0), function* () {
        yield* currentBuilder.if(secondVarResult.and(1).eq(1), function* () {
          yield* currentBuilder.compound(result, "*=", firstVarResult)
        })
        yield* currentBuilder.compound(firstVarResult, "*=", firstVarResult)
        yield* currentBuilder.compound(secondVarResult, ">>=", 1)
      })

      return result
    }
  )

const powers = { i32: ipow("i32"), u32: ipow("u32") }

const comparisons: Readonly<Record<string, (a: E, b: E) => E>> = {
  equal: (left, right) => left.eq(right),
  notEqual: (left, right) => left.ne(right),
  less: (left, right) => left.lt(right),
  lessEqual: (left, right) => left.le(right),
  greater: (left, right) => left.gt(right),
  greaterEqual: (left, right) => left.ge(right)
}

const promote = (left: Scalar, right: Scalar): Scalar =>
  left === "f32" || right === "f32" ? "f32" : left === "i32" || right === "i32" ? "i32" : "u32"

const binaryValue = (op: string, scalar: Scalar): Option.Option<(a: E, b: E) => E> =>
  Match.value(op).pipe(
    Match.when("add", () => Option.some((left: E, right: E) => left.add(right))),
    Match.when("subtract", () => Option.some((left: E, right: E) => left.sub(right))),
    Match.when("multiply", () => Option.some((left: E, right: E) => left.mul(right))),
    Match.when("divide", () => Option.some((left: E, right: E) => left.div(right))),
    Match.when("minimum", () => Option.some((left: E, right: E) => currentBuilder.min(left, right))),
    Match.when("maximum", () => Option.some((left: E, right: E) => currentBuilder.max(left, right))),
    Match.when("power", () =>
      Option.some(
        scalar === "f32"
          ? (left: E, right: E) => currentBuilder.pow(left, right)
          : (left: E, right: E) => powers[scalar](left, right)
      )
    ),
    Match.orElse(() => Option.none())
  )

const unary = (kernel: Kernel & { _tag: "Unary" }, input: Spec, output: Spec) =>
  Effect.gen(function* () {
    const scalar = yield* scalarOf("Unary", input.dtype)
    const out = yield* scalarOf("Unary", output.dtype)
    const transform = yield* Effect.mapError(Effect.fromOption(unaryValue(kernel.op, scalar, out)), () =>
      unsupported("Unary", `no ${kernel.op}`)
    )
    return yield* elementwise(`unary_${kernel.op}`, [scalar], output, (read) => transform(read(0)), [input.shape])
  })

const binary = (kernel: Kernel & { _tag: "Binary" }, firstSpec: Spec, secondSpec: Spec, output: Spec) =>
  Effect.gen(function* () {
    const ta = yield* scalarOf("Binary", firstSpec.dtype)
    const tb = yield* scalarOf("Binary", secondSpec.dtype)
    const compare = comparisons[kernel.op]
    const work = compare === undefined ? yield* scalarOf("Binary", output.dtype) : promote(ta, tb)
    const currentCompare =
      compare ??
      (yield* Effect.mapError(Effect.fromOption(binaryValue(kernel.op, work)), () =>
        unsupported("Binary", `no ${kernel.op}`)
      ))
    return yield* elementwise(
      `binary_${kernel.op}`,
      [ta, tb],
      output,
      (read) => currentCompare(convert(read(0), ta, work), convert(read(1), tb, work)),
      [firstSpec.shape, secondSpec.shape]
    )
  })

const normaliseAxis = (kernel: string, axis: Option.Option<number>, rank: number) =>
  Option.match(axis, {
    onNone: () => Effect.succeedNone,
    onSome: (delta) =>
      delta >= -rank && delta < rank
        ? Effect.succeedSome(delta < 0 ? delta + rank : delta)
        : Effect.fail(unsupported(kernel, `axis ${delta} is out of range for rank ${rank}`))
  })

/** Each run is the elements along the axis, or the whole array without one. */
const runs = (shape: ReadonlyArray<number>, axis: Option.Option<number>) =>
  Option.match(axis, {
    onNone: () => ({ count: 1, extent: size(shape), stride: 1, base: (_: E): E => currentBuilder.u32(0) }),
    onSome: (delta) => ({
      count: size(shape) / Math.max(1, shape[delta] ?? 1),
      extent: shape[delta] ?? 0,
      stride: strides(shape)[delta] ?? 1,
      base: (options: E): E => runBase(options, shape, delta)
    })
  })

const reduce = (kernel: Kernel & { _tag: "Reduce" }, input: Spec, output: Spec) =>
  Effect.gen(function* () {
    const scalar = yield* scalarOf("Reduce", input.dtype)
    const out = yield* scalarOf("Reduce", output.dtype)
    const axis = yield* normaliseAxis("Reduce", Option.fromUndefinedOr(kernel.axis), input.shape.length)
    const run = runs(input.shape, axis)
    const count = size(input.shape) === 0 && Option.isNone(axis) ? 1 : run.count
    const isArg = kernel.op === "argmin" || kernel.op === "argmax"
    if (run.extent === 0 && kernel.op !== "sum" && kernel.op !== "prod") {
      return yield* unsupported("Reduce", `${kernel.op} of an empty axis`)
    }

    const io = outputs([scalar], wgslType(out))
    const { input0, output: result } = io.$
    const better = (item: E, best: E): E =>
      kernel.op === "min" || kernel.op === "argmin" ? item.lt(best) : item.gt(best)
    const emitted: Emitted = {
      entry: entry(`reduce_${kernel.op}`, count, function* (options: E) {
        const base = yield* currentBuilder.let("base", run.base(options))
        const at = (key: E): E => input0.at(base.add(key.mul(run.stride)))
        const element = (key: E): E => convert(at(key), scalar, isArg ? scalar : out)
        if (kernel.op === "sum" || kernel.op === "prod") {
          const acc = yield* currentBuilder.var("acc", construct(out)(kernel.op === "sum" ? 0 : 1))
          yield* currentBuilder.for("k", 0, run.extent, function* (key: E) {
            yield* currentBuilder.compound(acc, kernel.op === "sum" ? "+=" : "*=", element(key))
          })
          yield* currentBuilder.assign(result.at(options), acc)
        } else {
          const best = yield* currentBuilder.var("best", element(currentBuilder.u32(0)))
          const index = yield* currentBuilder.var("index", currentBuilder.u32(0))
          yield* currentBuilder.for("k", 1, run.extent, function* (key: E) {
            yield* currentBuilder.if(better(element(key), best), function* () {
              yield* currentBuilder.assign(best, element(key))
              yield* currentBuilder.assign(index, key)
            })
          })
          yield* currentBuilder.assign(result.at(options), isArg ? currentBuilder.i32(index) : best)
        }
      }),
      invocations: count,
      uniform: Option.none()
    }
    return emitted
  })

const scan = (kernel: Kernel & { _tag: "Scan" }, input: Spec, output: Spec) =>
  Effect.gen(function* () {
    const scalar = yield* scalarOf("Scan", input.dtype)
    const out = yield* scalarOf("Scan", output.dtype)
    const axis = yield* normaliseAxis("Scan", Option.fromUndefinedOr(kernel.axis), input.shape.length)

    const run = runs(input.shape, axis)
    const io = outputs([scalar], wgslType(out))
    const { input0, output: result } = io.$
    const emitted: Emitted = {
      entry: entry(`scan_${kernel.op}`, run.count, function* (options: E) {
        const base = yield* currentBuilder.let("base", run.base(options))
        const acc = yield* currentBuilder.var("acc", construct(out)(0))
        yield* currentBuilder.for("k", 0, run.extent, function* (key: E) {
          const at = yield* currentBuilder.let("at", base.add(key.mul(run.stride)))
          yield* currentBuilder.compound(acc, "+=", convert(input0.at(at), scalar, out))
          yield* currentBuilder.assign(result.at(at), acc)
        })
      }),
      invocations: run.extent === 0 ? 0 : run.count,
      uniform: Option.none()
    }
    return emitted
  })

const histogram = (kernel: Kernel & { _tag: "Histogram" }, input: Spec) =>
  Effect.gen(function* () {
    const scalar = yield* scalarOf("Histogram", input.dtype)
    if (!(kernel.max > kernel.min) || !Number.isInteger(kernel.bins) || kernel.bins < 1) {
      return yield* unsupported("Histogram", "needs whole bins ≥ 1 and max > min")
    }

    const io = outputs([scalar], currentBuilder.atomic(currentBuilder.u32))
    const { input0, output: counts } = io.$
    const count = size(input.shape)
    const scale = kernel.bins / (kernel.max - kernel.min)
    const emitted: Emitted = {
      entry: entry("histogram", count, function* (item: E) {
        const letResult = yield* currentBuilder.let("x", convert(input0.at(item), scalar, "f32"))
        yield* currentBuilder.if(letResult.ge(kernel.min).and(letResult.le(kernel.max)), function* () {
          const bin = yield* currentBuilder.let(
            "bin",
            currentBuilder.min(
              currentBuilder.u32(currentBuilder.floor(letResult.sub(kernel.min).mul(scale))),
              kernel.bins - 1
            )
          )
          yield* currentBuilder.exec(currentBuilder.atomicAdd(counts.at(bin), 1))
        })
      }),
      invocations: count,
      uniform: Option.none()
    }
    return emitted
  })

const arityError = (kernel: Kernel, position: number, given: number) =>
  unsupported(kernel._tag, `takes ${position} inputs, given ${given}`)

const one = (kernel: Kernel, specs: ReadonlyArray<Spec>) =>
  Array.match(specs, {
    onEmpty: () => Effect.fail(arityError(kernel, 1, 0)),
    onNonEmpty: ([spec, ...rest]) =>
      Array.isReadonlyArrayEmpty(rest) ? Effect.succeed(spec) : Effect.fail(arityError(kernel, 1, specs.length))
  })

const two = (kernel: Kernel, specs: ReadonlyArray<Spec>) =>
  Array.match(specs, {
    onEmpty: () => Effect.fail(arityError(kernel, 2, 0)),
    onNonEmpty: ([spec, ...rest]) =>
      Array.match(rest, {
        onEmpty: () => Effect.fail(arityError(kernel, 2, 1)),
        onNonEmpty: ([other, ...more]) =>
          Array.isReadonlyArrayEmpty(more)
            ? Effect.succeed([spec, other] as const)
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
  const [second, third] = kernel.keys
  return kernel.dtype === "f64"
    ? Effect.fail(unsupported("Philox", "WebGPU has no f64"))
    : Option.match(words, {
        onNone: () => Effect.fail(unsupported("Philox", "needs its key words (Kernel.philoxWords)")),
        onSome: ({ k0, k1, stream }): Effect.Effect<Emitted> =>
          Effect.succeed({
            entry: kernel.dtype === "u32" ? Philox.u32 : Philox.f32,
            invocations: count,
            uniform: Option.some(new Uint32Array([k0, k1, stream, second, third, count]))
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
      Unary: (key) => Effect.flatMap(one(key, specs), (spec) => unary(key, spec, output)),
      Binary: (key) =>
        Effect.flatMap(two(key, specs), ([firstSpec, secondSpec]) => binary(key, firstSpec, secondSpec, output)),
      Reduce: (key) => Effect.flatMap(one(key, specs), (spec) => reduce(key, spec, output)),
      Scan: (key) => Effect.flatMap(one(key, specs), (spec) => scan(key, spec, output)),
      Histogram: (key) => Effect.flatMap(one(key, specs), (spec) => histogram(key, spec)),
      Philox: (key) =>
        Array.isReadonlyArrayEmpty(specs) ? philox(key, words) : Effect.fail(arityError(key, 0, specs.length))
    })
  )
