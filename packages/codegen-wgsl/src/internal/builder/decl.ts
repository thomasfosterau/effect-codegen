// Module-scope declarations: structures, constants, overrides, variables,
// bindings, functions and compute entry points.
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Ast from "../../Ast.ts"
import * as Declaration from "../../Declaration.ts"
import { Block, type BlockState, attempt, emit, fresh, newScope, run, use } from "./block.ts"
import {
  type AnyExpr,
  type Arg,
  type BindingInfo,
  BuilderError,
  type Decl,
  type EntryInfo,
  type Expr,
  type ExprInfo,
  type Fields,
  type Nothing,
  type StructT,
  type U32,
  type VecT,
  type WType,
  abstractInt,
  call,
  declsOf,
  fail,
  identifier,
  isExpr,
  lift,
  make,
  mergeRefs,
  named,
  nothing,
  sameType,
  u32,
  vecOf
} from "./core.ts"

const nonNegativeInteger = (value: number, where: string) =>
  Number.isInteger(value) && value >= 0 ? value : fail(where, `${value} is not a non-negative integer`)

// ---------------------------------------------------------------------------
// Structures
// ---------------------------------------------------------------------------

export interface StructType<F extends Fields> extends StructT<F> {
  /** `Name(a, b, …)`, every member given. */
  readonly make: (values: { readonly [K in keyof F]: Arg<F[K]> | Expr<F[K]> }) => Expr<StructT<F>>
}

/** A structure. Members keep the order they are given in. */
export const struct = <F extends Fields>(name: string, fields: F): StructType<F> => {
  const ident = identifier(name, name)
  const entries = Record.toEntries(fields)
  const members = Array.map(
    entries,
    ([key, type]) =>
      new Declaration.StructMember({ attributes: [], name: identifier(key, `${name}.${key}`), type: type.ast })
  )
  if (!Array.isArrayNonEmpty(members)) {
    return fail(name, "a structure needs at least one member")
  }
  const refs = mergeRefs(Array.map(entries, ([, type]) => ({ refs: declsOf(type) })))
  const decl: Decl = {
    name,
    kind: "struct",
    build: Effect.succeed({ declaration: new Declaration.Struct({ name: ident, members }), refs })
  }
  const ast = new Ast.TypeName({ name: ident })
  const construct = (values: Readonly<Record<string, ExprInfo | number | boolean>>): AnyExpr => {
    const parts = Array.map(entries, ([key, type]) => {
      const lifted = Option.match(Record.get(values, key), {
        onNone: () => fail(`${name}.make`, `no ${key}`),
        onSome: (value) => lift(value, type, `${name}.${key}`)
      })
      return sameType(lifted.type, type)
        ? lifted
        : fail(`${name}.make`, `${key} is a ${type.wgsl}, not a ${lifted.type.wgsl}`)
    })
    return make(
      new Ast.Construct({ type: ast, args: Array.map(parts, (part) => part.node) }),
      self,
      mergeRefs([...parts, { refs: [decl] }])
    )
  }
  const self: StructType<F> = {
    kind: "struct",
    name,
    fields,
    decl,
    ast,
    wgsl: name,
    make: construct as StructType<F>["make"]
  }
  return self
}

// ---------------------------------------------------------------------------
// Constants, overrides and variables
// ---------------------------------------------------------------------------

/** `const NAME = value;` at module scope; `value` must be a const-expression. */
export const constant = <T extends WType>(name: string, value: Expr<T>): Expr<T> => {
  const decl: Decl = {
    name,
    kind: "const",
    build: Effect.succeed({
      declaration: new Ast.Const({ name: identifier(name, name), value: value.node }),
      refs: value.refs
    })
  }
  return named(name, value.type, [decl]) as Expr<T>
}

const overrideAttributes = (id: Option.Option<number>, name: string): ReadonlyArray<Declaration.Attribute> =>
  Array.map(
    Array.fromOption(id),
    (count) => new Declaration.ValueAttribute({ name: "id", value: abstractInt(nonNegativeInteger(count, name)) })
  )

/**
 * `override NAME: T = value;`: a constant the pipeline can set when it is
 * created, by name or by `id`.
 */
export const override = <T extends WType>(
  name: string,
  type: T,
  options: { readonly default?: Arg<T>; readonly id?: number } = {}
): Expr<T> => {
  if (type.kind !== "scalar") {
    return fail(name, `an override is a scalar, not a ${type.wgsl}`)
  }
  const fields = {
    attributes: overrideAttributes(Option.fromUndefinedOr(options.id), name),
    name: identifier(name, name),
    type: type.ast
  }
  const value = Option.map(Option.fromUndefinedOr(options.default), (amount) => lift(amount, type, name))
  const declaration = Option.match(value, {
    onNone: () => new Declaration.Override(fields),
    onSome: (exprInfo) => new Declaration.Override({ ...fields, value: exprInfo.node })
  })
  const decl: Decl = {
    name,
    kind: "override",
    build: Effect.succeed({
      declaration,
      refs: Option.match(value, { onNone: () => [], onSome: (exprInfo) => exprInfo.refs })
    })
  }
  return named(name, type, [decl]) as Expr<T>
}

const moduleVar = <T extends WType>(name: string, type: T, addressSpace: "workgroup" | "private"): Expr<T> => {
  const decl: Decl = {
    name,
    kind: "var",
    build: Effect.succeed({
      declaration: new Declaration.GlobalVar({
        attributes: [],
        name: identifier(name, name),
        addressSpace,
        type: type.ast
      }),
      refs: declsOf(type)
    })
  }
  return named(name, type, [decl], true) as Expr<T>
}

/** `var<workgroup> name: T;`: memory shared by a compute workgroup, zeroed at the start of each dispatch. */
export const workgroup = <T extends WType>(name: string, type: T): Expr<T> => moduleVar(name, type, "workgroup")

/** `var<private> name: T;`: memory private to each invocation, visible to every function it calls. */
export const privateVar = <T extends WType>(name: string, type: T): Expr<T> =>
  containsAtomic(type)
    ? fail(name, "atomics live only in storage or workgroup memory")
    : moduleVar(name, type, "private")

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

const containsAtomic = (wType: WType): boolean =>
  wType.kind === "atomic" ||
  (wType.kind === "array" && containsAtomic(wType.element)) ||
  (wType.kind === "struct" && Array.some(Record.values(wType.fields), containsAtomic))

/** A resource a binding holds, before it has a slot. */
export interface Resource<T extends WType = WType> {
  readonly resource: BindingInfo["resource"]
  readonly type: T
}

/** A uniform buffer holding a `T`. */
export const uniform = <T extends WType>(type: T): Resource<T> =>
  containsAtomic(type) ? fail("uniform", "a uniform buffer can't hold atomics") : { resource: "uniform", type }

/** A storage buffer holding a `T`, read-only unless `access` is `"read_write"`. */
export const storage = <T extends WType>(type: T, access: "read" | "read_write" = "read"): Resource<T> =>
  access === "read" && containsAtomic(type)
    ? fail("storage", "atomics need a read_write storage buffer")
    : { resource: access === "read" ? "read-only-storage" : "storage", type }

/** A bind group: its index, its bindings in slot order, and an expression for each by name. */
export interface Group<R extends Record<string, Resource>> {
  readonly index: number
  readonly bindings: ReadonlyArray<BindingInfo>
  readonly $: { readonly [K in keyof R]: Expr<R[K]["type"]> }
}

const bindingVar = (info: BindingInfo): Declaration.GlobalVar => {
  const fields = {
    attributes: [
      new Declaration.ValueAttribute({ name: "group", value: abstractInt(info.group) }),
      new Declaration.ValueAttribute({ name: "binding", value: abstractInt(info.binding) })
    ],
    name: identifier(info.name, info.name),
    type: info.type.ast
  }
  return info.resource === "uniform"
    ? new Declaration.GlobalVar({ ...fields, addressSpace: "uniform" })
    : info.resource === "storage"
      ? new Declaration.GlobalVar({ ...fields, addressSpace: "storage", access: "read_write" })
      : new Declaration.GlobalVar({ ...fields, addressSpace: "storage" })
}

/**
 * A bind group: each resource gets the next binding slot, in the order
 * given, and is declared under its key.
 */
export const group = <R extends Record<string, Resource>>(index: number, resources: R): Group<R> => {
  nonNegativeInteger(index, "group")
  const bindings = Array.map(Record.toEntries(resources), ([name, { resource, type }], binding): BindingInfo => ({
    group: index,
    binding,
    name,
    resource,
    type
  }))
  const exprs = Array.map(bindings, (info) => {
    const decl: Decl = {
      name: info.name,
      kind: "binding",
      binding: info,
      build: Effect.succeed({ declaration: bindingVar(info), refs: declsOf(info.type) })
    }
    return [info.name, named(info.name, info.type, [decl], info.resource === "storage")] as const
  })
  return { index, bindings, $: Record.fromEntries(exprs) as Group<R>["$"] }
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

export type Params = ReadonlyArray<readonly [string, WType]>

type ExprsOf<P extends Params> = {
  readonly [K in keyof P]: P[K] extends readonly [string, infer T extends WType] ? Expr<T> : never
}
type ArgsOf<P extends Params> = {
  readonly [K in keyof P]: P[K] extends readonly [string, infer T extends WType] ? Arg<T> | Expr<T> : never
}

/** A WGSL function: call it to get an expression (or, returning nothing, a statement). */
export interface Fn<P extends Params, R extends WType | Nothing> {
  (...args: ArgsOf<P>): R extends WType ? Expr<R> : Effect.Effect<void, never, Block>
  readonly decl: Decl
}

type Gives<R extends WType | Nothing> = R extends WType ? Expr<R> | void : void

type FnBody<P extends Params, R extends WType | Nothing> = (
  ...params: ExprsOf<P>
) =>
  | Effect.gen.Return<Gives<R>, BuilderError, Block>
  | Effect.Effect<Gives<R>, BuilderError, Block>
  | (R extends WType ? Expr<R> : void)

type AnyBody = (...params: ReadonlyArray<AnyExpr>) => ReturnType<FnBody<Params, WType | Nothing>>

interface BuiltBody {
  readonly params: ReadonlyArray<{ readonly name: string; readonly type: WType }>
  readonly statements: ReadonlyArray<Ast.Statement>
  readonly refs: ReadonlyArray<Decl>
}

const give = (label: string, state: BlockState, result: AnyExpr) =>
  Effect.gen(function* () {
    const { returns } = state.scope
    if (returns.kind === "nothing") {
      return yield* new BuilderError({ where: label, reason: "gives a value but returns nothing" })
    }
    const value = yield* attempt(() => lift(result, returns, label))
    if (!sameType(value.type, returns)) {
      return yield* new BuilderError({ where: label, reason: `gives a ${value.type.wgsl}, not a ${returns.wgsl}` })
    }

    use(state.scope, [value])
    state.statements.push(new Ast.Return({ value: value.node }))
    return value
  })

const endsByReturning = (label: string, state: BlockState) => {
  const { returns } = state.scope
  const returned = Option.exists(Array.last(state.statements), (last) => last instanceof Ast.Return)
  return returns.kind === "nothing" || returned
    ? Effect.void
    : Effect.fail(new BuilderError({ where: label, reason: `must end by returning a ${returns.wgsl}` }))
}

/** Appends `return result;` for a body that gives its result. */
const finish = (label: string, state: BlockState, result: AnyExpr | void) =>
  isExpr(result) ? give(label, state, result) : endsByReturning(label, state)

/**
 * Builds a function body: names the parameters, runs the body, and adds the
 * trailing `return` for a body that gives its result.
 */
const buildBody = (label: string, params: Params, returns: WType | Nothing, body: AnyBody) =>
  Effect.gen(function* () {
    const scope = newScope(label, returns)
    const locals = Array.map(params, ([name, type]) => ({ name: fresh(scope, name), type }))
    const state: BlockState = { statements: [], scope }
    const result = yield* run<AnyExpr | void>(() =>
      body(...Array.map(locals, (local) => named(local.name, local.type)))
    ).pipe(Effect.provideService(Block, state))
    yield* finish(label, state, result)
    const signature =
      returns.kind === "nothing"
        ? Array.map(params, ([, wType]) => wType)
        : [...Array.map(params, ([, wType]) => wType), returns]
    use(
      scope,
      Array.map(signature, (wType) => ({ refs: declsOf(wType) }))
    )
    const refs = Array.fromIterable(scope.refs)
    // A local shadowing a module-scope name would make later uses of that name mean the local.
    const shadowed = Array.findFirst(refs, (ref) => MutableHashMap.has(scope.names, ref.name))
    if (Option.isSome(shadowed)) {
      return yield* new BuilderError({
        where: label,
        reason: `a local name shadows the module-scope ${shadowed.value.name} it uses`
      })
    }

    return { params: locals, statements: state.statements, refs } satisfies BuiltBody
  })

const fnDeclaration = (name: string, returns: WType | Nothing, built: BuiltBody): Declaration.Fn => {
  const fields = {
    attributes: [],
    name: identifier(name, name),
    params: Array.map(
      built.params,
      (param) => new Declaration.Param({ attributes: [], name: identifier(param.name, name), type: param.type.ast })
    ),
    body: built.statements
  }
  return returns.kind === "nothing"
    ? new Declaration.Fn(fields)
    : new Declaration.Fn({ ...fields, returns: new Declaration.ReturnType({ attributes: [], type: returns.ast }) })
}

/**
 * A function. The body gets an expression for each parameter, and either
 * gives the result (`(a, b) => a.add(b)`) or is a generator using statements
 * and `return`. A function returning `nothing` is called as a statement.
 */
export const fn = <const P extends Params, R extends WType | Nothing>(
  name: string,
  params: P,
  returns: R,
  body: FnBody<P, R>
): Fn<P, R> => {
  const decl: Decl = {
    name,
    kind: "fn",
    build: Effect.map(buildBody(name, params, returns, body as AnyBody), (built) => ({
      declaration: fnDeclaration(name, returns, built),
      refs: built.refs
    }))
  }
  const checkedArgs = (args: ReadonlyArray<ExprInfo | number | boolean>) =>
    args.length === params.length
      ? Array.map(params, ([param, type], index) => {
          const exprInfo = lift(args[index] ?? 0, type, `${name}(${param})`)
          return sameType(exprInfo.type, type)
            ? exprInfo
            : fail(name, `${param} is a ${type.wgsl}, not a ${exprInfo.type.wgsl}`)
        })
      : fail(name, `takes ${params.length} arguments, not ${args.length}`)
  const self = (...args: ReadonlyArray<ExprInfo | number | boolean>) =>
    returns.kind === "nothing"
      ? Effect.flatMap(
          attempt(() => call(name, checkedArgs(args), u32, { refs: [decl] })),
          (anyExpr) => emitCall(anyExpr)
        )
      : call(name, checkedArgs(args), returns, { refs: [decl] })
  return Object.assign(self, { decl }) as unknown as Fn<P, R>
}

const emitCall = (exprInfo: ExprInfo) =>
  exprInfo.node instanceof Ast.Call
    ? Effect.asVoid(emit(new Ast.CallStatement({ call: exprInfo.node }), [exprInfo]))
    : Effect.die("a function call is always a call")

// ---------------------------------------------------------------------------
// Compute entry points
// ---------------------------------------------------------------------------

const computeBuiltins = {
  global_invocation_id: vecOf("u32", 3),
  local_invocation_id: vecOf("u32", 3),
  local_invocation_index: u32,
  workgroup_id: vecOf("u32", 3),
  num_workgroups: vecOf("u32", 3)
} as const

export type ComputeBuiltin = keyof typeof computeBuiltins

type BuiltinExprs<B extends Record<string, ComputeBuiltin>> = {
  readonly [K in keyof B]: B[K] extends "local_invocation_index" ? Expr<U32> : Expr<VecT<"u32", 3>>
}

/** A compute entry point, ready to link. */
export interface Entry extends EntryInfo {
  readonly decl: Decl
}

const workgroupSize = (name: string, size: number | readonly [number, number?, number?]) => {
  const [xValue, yValue = 1, zValue = 1] = Predicate.isNumber(size) ? [size] : size
  return Array.every([xValue, yValue, zValue], (count) => Number.isInteger(count) && count >= 1) &&
    xValue * yValue * zValue <= 256
    ? ([xValue, yValue, zValue] as const)
    : fail(
        name,
        `workgroup size ${[xValue, yValue, zValue].join("×")} must be positive and hold at most 256 invocations`
      )
}

const sizeAttribute = ([xValue, yValue, zValue]: readonly [number, number, number]) =>
  zValue !== 1
    ? new Declaration.WorkgroupSize({ x: abstractInt(xValue), y: abstractInt(yValue), z: abstractInt(zValue) })
    : yValue !== 1
      ? new Declaration.WorkgroupSize({ x: abstractInt(xValue), y: abstractInt(yValue) })
      : new Declaration.WorkgroupSize({ x: abstractInt(xValue) })

/**
 * A compute entry point: `@compute @workgroup_size(x, y, z) fn name(…)`.
 * `builtins` names the built-in inputs the body reads.
 */
export const compute = <const B extends Record<string, ComputeBuiltin>>(
  name: string,
  options: {
    readonly workgroupSize: number | readonly [number, number?, number?]
    readonly builtins?: B
  },
  body: (
    builtins: BuiltinExprs<B>
  ) => Effect.gen.Return<void, BuilderError, Block> | Effect.Effect<void, BuilderError, Block>
): Entry => {
  const size = workgroupSize(name, options.workgroupSize)
  const builtins = Record.toEntries<string, ComputeBuiltin>(options.builtins ?? {})
  const params: Params = Array.map(builtins, ([key, builtin]) => [key, computeBuiltins[builtin]] as const)
  const withBuiltins: AnyBody = (...args) =>
    body(Record.fromEntries(Array.map(builtins, ([key], index) => [key, args[index]] as const)) as BuiltinExprs<B>)
  const decl: Decl = {
    name,
    kind: "entry",
    build: Effect.map(buildBody(name, params, nothing, withBuiltins), (built) => ({
      declaration: new Declaration.Fn({
        attributes: [new Declaration.FlagAttribute({ name: "compute" }), sizeAttribute(size)],
        name: identifier(name, name),
        params: Array.map(
          Array.zip(built.params, builtins),
          ([part, [, builtin]]) =>
            new Declaration.Param({
              attributes: [new Declaration.Builtin({ value: builtin })],
              name: identifier(part.name, name),
              type: part.type.ast
            })
        ),
        body: built.statements
      }),
      refs: built.refs
    }))
  }
  return { name, stage: "compute", workgroupSize: size, decl }
}

/**
 * The arguments of an indirect dispatch, as `dispatchWorkgroupsIndirect`
 * reads them from a buffer: three `u32` workgroup counts.
 */
export const DispatchIndirectArgs = struct("DispatchIndirectArgs", { x: u32, y: u32, z: u32 })
