// Statements. A function body is an Effect generator: each `yield*` of a
// statement appends its node to the `Block` service, which the function,
// entry point or enclosing statement provides.
import * as Arr from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as MutableHashMap from "effect/MutableHashMap"
import * as MutableHashSet from "effect/MutableHashSet"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import * as Ast from "../../Ast.ts"
import {
  type AnyExpr,
  type Arg,
  type ArithmeticOp,
  type Bool,
  type BoolArg,
  BuilderError,
  type Decl,
  type Expr,
  type ExprInfo,
  type I32,
  type Nothing,
  type ScalarT,
  type U32,
  type WType,
  addressOf,
  arithmetic,
  bitwise,
  bool,
  declsOf,
  i32,
  identifier,
  isExpr,
  lift,
  make,
  named,
  sameType,
  shift,
  u32
} from "./core.ts"

/** What a whole function body shares: its local names and what it refers to. */
export interface Scope {
  readonly label: string
  readonly names: MutableHashMap.MutableHashMap<string, number>
  readonly refs: MutableHashSet.MutableHashSet<Decl>
  /** The type `return` gives. */
  readonly returns: WType | Nothing
}

export interface BlockState {
  readonly statements: Array<Ast.Statement>
  readonly scope: Scope
}

/** The block statements are appended to. */
export class Block extends Context.Service<Block, BlockState>()("@thomasfosterau/effect-codegen-wgsl/Builder/Block") {}

export const newScope = (label: string, returns: WType | Nothing): Scope => ({
  label,
  names: MutableHashMap.empty(),
  refs: MutableHashSet.empty(),
  returns
})

/** Records what `parts` refer to. */
export const use = (scope: Scope, parts: ReadonlyArray<{ readonly refs: ReadonlyArray<Decl> }>): void =>
  Arr.forEach(parts, (p) => Arr.forEach(p.refs, (r) => MutableHashSet.add(scope.refs, r)))

/** Appends a statement, recording what `parts` refer to. */
export const emit = (statement: Ast.Statement, parts: ReadonlyArray<{ readonly refs: ReadonlyArray<Decl> }> = []) =>
  Block.useSync((b) => {
    use(b.scope, parts)
    b.statements.push(statement)
  })

/** Fails the body being built. */
const failBody = (reason: string) => Block.use((b) => Effect.fail(new BuilderError({ where: b.scope.label, reason })))

/** `name`, or `name_2`, `name_3`, … when the function already has one. */
export const fresh = (scope: Scope, name: string): string => {
  identifier(name, scope.label)
  const n = Option.getOrElse(MutableHashMap.get(scope.names, name), () => 0)
  MutableHashMap.set(scope.names, name, n + 1)
  return n === 0 ? name : `${name}_${n + 1}`
}

/**
 * A body: a generator function using statements (the usual form), a function
 * giving an Effect or a plain value, or an Effect.
 */
export type Body<A = void> =
  | Effect.Effect<A, BuilderError, Block>
  | (() => Effect.gen.Return<A, BuilderError, Block> | Effect.Effect<A, BuilderError, Block> | A)

type Result<A> = Effect.gen.Return<A, BuilderError, Block> | Effect.Effect<A, BuilderError, Block> | A

const isGenerator = <A>(x: Result<A>): x is Effect.gen.Return<A, BuilderError, Block> =>
  P.isObject(x) && P.hasProperty(x, "next") && P.isFunction(x.next) && P.hasProperty(x, "throw")

const runResult = <A>(result: Result<A>): Effect.Effect<A, BuilderError, Block> =>
  isGenerator(result) ? Effect.gen(() => result) : Effect.isEffect(result) ? result : Effect.succeed(result)

/** Runs a body, turning misuse thrown while building an expression into a failure. */
export const run = <A>(body: Body<A>): Effect.Effect<A, BuilderError, Block> =>
  (Effect.isEffect(body) ? body : Effect.suspend(() => runResult(body()))).pipe(
    Effect.catchDefect((defect) => (defect instanceof BuilderError ? Effect.fail(defect) : Effect.die(defect)))
  )

/** Runs `body` as a nested block, giving its statements. */
export const nested = <A>(body: Body<A>) =>
  Effect.gen(function* () {
    const outer = yield* Block
    const inner: BlockState = { statements: [], scope: outer.scope }
    const value = yield* run(body).pipe(Effect.provideService(Block, inner))
    return { statements: inner.statements, value }
  })

/** Runs `f`, which may throw a `BuilderError` while building an expression. */
export const attempt = <A>(f: () => A) =>
  Effect.try({
    try: f,
    catch: (e) => (e instanceof BuilderError ? e : new BuilderError({ where: "builder", reason: String(e) }))
  })

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

/** `let name = value;`: the value, named, so it is worked out once. */
export const declareLet = <T extends WType>(name: string, value: Expr<T>): Effect.Effect<Expr<T>, never, Block> =>
  Block.useSync((b) => {
    const id = fresh(b.scope, name)
    use(b.scope, [value])
    b.statements.push(new Ast.Let({ name: identifier(id, b.scope.label), value: value.node }))
    return named(id, value.type) as Expr<T>
  })

/**
 * `var name = value;`, or `var name: T;` (zeroed) given a type: a variable
 * that `assign` and `compound` can change, as can its components and members.
 */
export function declareVar<T extends WType>(name: string, value: Expr<T>): Effect.Effect<Expr<T>, never, Block>
export function declareVar<T extends WType>(name: string, type: T): Effect.Effect<Expr<T>, never, Block>
export function declareVar(name: string, value: AnyExpr | WType): Effect.Effect<AnyExpr, never, Block> {
  return Block.useSync((b) => {
    const id = fresh(b.scope, name)
    const ident = identifier(id, b.scope.label)
    if (isExpr(value)) {
      use(b.scope, [value])
      b.statements.push(new Ast.Var({ name: ident, value: value.node }))
      return named(id, value.type, [], true)
    }
    use(b.scope, [{ refs: declsOf(value) }])
    b.statements.push(new Ast.Var({ name: ident, type: value.ast }))
    return named(id, value, [], true)
  })
}

// ---------------------------------------------------------------------------
// Assignment
// ---------------------------------------------------------------------------

const writable = (target: ExprInfo) =>
  target.lvalue ? Effect.void : failBody("can't assign to a value: only a var, a writable binding or a part of one")

/** `target = value;` for a var, a writable binding, or a component or member of one. */
export const assign = <T extends WType>(target: Expr<T>, value: Arg<T> | BoolArg | ExprInfo) =>
  Effect.gen(function* () {
    yield* writable(target)
    if (target.type.kind === "atomic") {
      return yield* failBody("an atomic is written with atomicStore")
    }
    const v = yield* attempt(() => lift(value, target.type))
    if (!sameType(v.type, target.type)) {
      return yield* failBody(`can't assign a ${v.type.wgsl} to a ${target.type.wgsl}`)
    }
    return yield* emit(new Ast.Assign({ target: target.node, op: "=", value: v.node }), [target, v])
  })

type CompoundOp = "+=" | "-=" | "*=" | "/=" | "%=" | "&=" | "|=" | "^=" | "<<=" | ">>="

const operation = (op: CompoundOp, target: ExprInfo, value: ExprInfo | number): AnyExpr => {
  const binaryOp = op.slice(0, -1)
  return binaryOp === "<<" || binaryOp === ">>"
    ? shift(binaryOp, target, value)
    : binaryOp === "&" || binaryOp === "|" || binaryOp === "^"
      ? bitwise(binaryOp, target, value)
      : arithmetic(binaryOp as ArithmeticOp, target, value)
}

/** `target += value;` and the other compound assignments. */
export const compound = <T extends WType>(target: Expr<T>, op: CompoundOp, value: Arg<T> | Expr<ScalarT> | ExprInfo) =>
  Effect.gen(function* () {
    yield* writable(target)
    // Type-check as the binary operation would; the result keeps the target's type.
    const checked = yield* attempt(() => operation(op, target, value))
    if (!sameType(checked.type, target.type) || !(checked.node instanceof Ast.Binary)) {
      return yield* failBody(`${target.type.wgsl} ${op} gives a ${checked.type.wgsl}`)
    }
    return yield* emit(new Ast.Assign({ target: target.node, op, value: checked.node.right }), [target, checked])
  })

/** `target++;`. */
export const increment = (target: Expr<I32> | Expr<U32>) =>
  Effect.andThen(writable(target), emit(new Ast.Increment({ target: target.node }), [target]))

/** `target--;`. */
export const decrement = (target: Expr<I32> | Expr<U32>) =>
  Effect.andThen(writable(target), emit(new Ast.Decrement({ target: target.node }), [target]))

// ---------------------------------------------------------------------------
// Control flow
// ---------------------------------------------------------------------------

const condition = (cond: BoolArg, where: string) =>
  attempt(() => lift(cond, bool)).pipe(
    Effect.filterOrElse(
      (c) => sameType(c.type, bool),
      (c) => failBody(`${where} needs a bool, not a ${c.type.wgsl}`)
    )
  )

const elseOf = (statements: ReadonlyArray<Ast.Statement>): Ast.If | Ast.Block =>
  Arr.match(statements, {
    onEmpty: () => new Ast.Block({ body: [] }),
    onNonEmpty: (all) => (all.length === 1 && all[0] instanceof Ast.If ? all[0] : new Ast.Block({ body: [...all] }))
  })

/**
 * `if cond { … } else { … }`. An `else` holding only another `if` prints
 * as `else if`.
 */
export const ifThen = (cond: BoolArg, then: Body<unknown>, otherwise?: Body<unknown>) =>
  Effect.gen(function* () {
    const c = yield* condition(cond, "if")
    const yes = yield* nested(then)
    const fields = { condition: c.node, body: yes.statements }
    if (otherwise === undefined) {
      return yield* emit(new Ast.If(fields), [c])
    }
    const no = yield* nested(otherwise)
    return yield* emit(new Ast.If({ ...fields, else: elseOf(no.statements) }), [c])
  })

type CaseValue = number | ReadonlyArray<number>

/** `switch selector { case …: {…} default: {…} }`. Case values are literals of the selector's type. */
export const switchOn = (
  selector: Expr<I32> | Expr<U32>,
  cases: ReadonlyArray<readonly [CaseValue, Body<unknown>]>,
  otherwise?: Body<unknown>
) =>
  Effect.gen(function* () {
    // One at a time: each case's body appends to the shared scope.
    const clauses = yield* Effect.forEach(
      cases,
      ([values, body]) =>
        Effect.gen(function* () {
          const list = yield* attempt(() =>
            Arr.map(P.isNumber(values) ? [values] : values, (v) => lift(v, selector.type).node)
          )
          const inner = yield* nested(body)
          return Arr.isReadonlyArrayNonEmpty(list)
            ? new Ast.SwitchClause({ selectors: list, body: inner.statements })
            : yield* failBody("a case needs at least one value")
        }),
      { concurrency: 1 }
    )
    const fallback = otherwise === undefined ? [] : (yield* nested(otherwise)).statements
    const last = new Ast.SwitchClause({ selectors: ["default"], body: fallback })
    return yield* emit(new Ast.Switch({ selector: selector.node, clauses: Arr.append(clauses, last) }), [selector])
  })

type CounterKind = "u32" | "i32"

/**
 * `for (var name = from; name < to; name++) { … }`, or stepping by `step`
 * (`name += step`). The counter is a u32 unless `from` or `to` is an i32.
 */
export const forRange = <S extends CounterKind = "u32">(
  name: string,
  from: Arg<ScalarT<S>>,
  to: Arg<ScalarT<S>>,
  body: (
    i: Expr<ScalarT<S>>
  ) => Effect.gen.Return<unknown, BuilderError, Block> | Effect.Effect<unknown, BuilderError, Block>,
  options: { readonly step?: Arg<U32> | Arg<I32> } = {}
) =>
  Effect.gen(function* () {
    const b = yield* Block
    const like = isExpr(from) ? from.type : isExpr(to) ? to.type : u32
    const [lo, hi] = yield* attempt(() => [lift(from, like), lift(to, like)] as const)
    if (!sameType(lo.type, hi.type)) {
      return yield* failBody(`a for loop from a ${lo.type.wgsl} to a ${hi.type.wgsl}`)
    }
    const id = fresh(b.scope, name)
    const counter = named(id, like, [], true) as Expr<ScalarT<S>>
    const inner = yield* nested(() => body(counter))
    const step = yield* attempt(() => Option.map(Option.fromUndefinedOr(options.step), (s) => lift(s, like)))
    const update = Option.match(step, {
      onNone: () => new Ast.Increment({ target: counter.node }),
      onSome: (s) => new Ast.Assign({ target: counter.node, op: "+=", value: s.node })
    })
    return yield* emit(
      new Ast.For({
        init: new Ast.Var({ name: identifier(id, b.scope.label), value: lo.node }),
        condition: new Ast.Binary({ op: "<", left: counter.node, right: hi.node }),
        update,
        body: inner.statements
      }),
      [lo, hi, ...Option.toArray(step)]
    )
  })

/** `while cond { … }`. */
export const whileLoop = (cond: BoolArg, body: Body<unknown>) =>
  Effect.gen(function* () {
    const c = yield* condition(cond, "while")
    const inner = yield* nested(body)
    return yield* emit(new Ast.While({ condition: c.node, body: inner.statements }), [c])
  })

/** `loop { … }`, left with `break` or `return`. */
export const loop = (body: Body<unknown>) =>
  Effect.flatMap(nested(body), (inner) => emit(new Ast.Loop({ body: inner.statements })))

export const breakLoop = emit(new Ast.Break({}))
export const continueLoop = emit(new Ast.Continue({}))

/** `return value;`, or `return;` in a function returning nothing. */
export const returnValue = (value?: ExprInfo | number | boolean) =>
  Effect.gen(function* () {
    const { returns } = (yield* Block).scope
    if (value === undefined) {
      return yield* returns.kind === "nothing" ? emit(new Ast.Return({})) : failBody(`return needs a ${returns.wgsl}`)
    }
    if (returns.kind === "nothing") {
      return yield* failBody("return with a value from a function returning nothing")
    }
    const v = yield* attempt(() => lift(value, returns))
    return sameType(v.type, returns)
      ? yield* emit(new Ast.Return({ value: v.node }), [v])
      : yield* failBody(`returns a ${v.type.wgsl}, not a ${returns.wgsl}`)
  })

/** Evaluates a call for its effect, such as an atomic whose old value isn't needed. */
export const exec = (e: ExprInfo) =>
  e.node instanceof Ast.Call
    ? emit(new Ast.CallStatement({ call: e.node }), [e])
    : emit(new Ast.PhonyAssign({ value: e.node }), [e])

/** `cond` as a bool expression. */
export const truth = (cond: BoolArg): Expr<Bool> => lift(cond, bool) as Expr<Bool>

// ---------------------------------------------------------------------------
// Synchronisation and atomics
// ---------------------------------------------------------------------------

const barrier = (name: string) =>
  emit(new Ast.CallStatement({ call: new Ast.Call({ callee: identifier(name, name), args: [] }) }))

export const workgroupBarrier = barrier("workgroupBarrier")
export const storageBarrier = barrier("storageBarrier")
export const textureBarrier = barrier("textureBarrier")

type AtomicExpr<S extends "i32" | "u32"> = ExprInfo & {
  readonly type: { readonly kind: "atomic"; readonly scalar: S }
}

const atomicElement = (name: string, target: ExprInfo) =>
  target.type.kind === "atomic"
    ? Effect.succeed(target.type.scalar === "u32" ? u32 : i32)
    : failBody(`${name} needs an atomic, not a ${target.type.wgsl}`)

/** `atomicStore(&target, value);`. */
export const atomicStore = <S extends "i32" | "u32">(target: AtomicExpr<S>, value: Expr<ScalarT<S>> | number) =>
  Effect.gen(function* () {
    const element = yield* atomicElement("atomicStore", target)
    const v = yield* attempt(() => lift(value, element))
    return yield* emit(
      new Ast.CallStatement({
        call: new Ast.Call({ callee: identifier("atomicStore", "atomicStore"), args: [addressOf(target), v.node] })
      }),
      [target, v]
    )
  })

/**
 * `let name = atomicCompareExchangeWeak(&target, compare, value);`, giving
 * the old value and whether it was exchanged. Weak: it may fail spuriously,
 * so callers loop.
 */
export const atomicCompareExchangeWeak = <S extends "i32" | "u32">(
  name: string,
  target: AtomicExpr<S>,
  compare: Expr<ScalarT<S>> | number,
  value: Expr<ScalarT<S>> | number
) =>
  Effect.gen(function* () {
    const b = yield* Block
    const element = yield* atomicElement("atomicCompareExchangeWeak", target)
    const [c, v] = yield* attempt(() => [lift(compare, element), lift(value, element)] as const)
    const id = fresh(b.scope, name)
    const callee = identifier("atomicCompareExchangeWeak", "atomicCompareExchangeWeak")
    yield* emit(
      new Ast.Let({
        name: identifier(id, b.scope.label),
        value: new Ast.Call({ callee, args: [addressOf(target), c.node, v.node] })
      }),
      [target, c, v]
    )
    const result = new Ast.Ident({ name: identifier(id, b.scope.label) })
    const member = (field: string) => new Ast.Member({ base: result, member: identifier(field, field) })
    return {
      oldValue: make(member("old_value"), element) as Expr<ScalarT<S>>,
      exchanged: make(member("exchanged"), bool) as Expr<Bool>
    }
  })
