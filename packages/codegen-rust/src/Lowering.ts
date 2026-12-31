/**
 * Lowers abstract operations into Rust: iterator chains where Rust has an
 * idiomatic form, and the shared loop desugaring where it doesn't. The only
 * module of this package that depends on the abstract package.
 *
 * @since 0.0.0
 */
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
import type * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Ast from "./Ast.ts"
import * as Ident from "./Ident.ts"

/**
 * What Rust 2024 can express, in the shared vocabulary.
 *
 * @since 0.0.0
 * @category capabilities
 */
export const capabilities: Capability.CapabilitySet = Capability.allExcept(["untaggedUnions", "exceptions", "float16"])

// Building blocks -------------------------------------------------------------

// A name from the standard library, known to be a valid identifier.
const known = (name: string): Identifier.Identifier =>
  new Identifier.Identifier({ language: Ident.rules.language, name, text: name })

const segment = (name: string, args?: Array.NonEmptyReadonlyArray<Ast.Type>): Ast.PathSegment =>
  args === undefined
    ? new Ast.PathSegment({ ident: known(name) })
    : new Ast.PathSegment({ ident: known(name), arguments: new Ast.AngleBracketedGenericArguments({ args }) })

const path = (...segments: Array.NonEmptyReadonlyArray<Ast.PathSegment>): Ast.Path =>
  new Ast.Path({ leadingColon: false, segments })

const typeNamed = (name: string, args?: Array.NonEmptyReadonlyArray<Ast.Type>): Ast.Type =>
  new Ast.TypePath({ path: path(segment(name, args)) })

const named = (...names: Array.NonEmptyReadonlyArray<string>): Ast.Expr =>
  new Ast.ExprPath({ path: path(...Array.map(names, (name) => segment(name))) })

const reference = (name: Identifier.Identifier): Ast.Expr =>
  new Ast.ExprPath({ path: path(new Ast.PathSegment({ ident: name })) })

const method = (receiver: Ast.Expr, name: string, args: ReadonlyArray<Ast.Expr> = [], turbofish?: Ast.Type): Ast.Expr =>
  turbofish === undefined
    ? new Ast.ExprMethodCall({ receiver, method: known(name), args })
    : new Ast.ExprMethodCall({
        receiver,
        method: known(name),
        args,
        turbofish: new Ast.AngleBracketedGenericArguments({ args: [turbofish] })
      })

const lit = (literal: Ast.Lit): Ast.Expr => new Ast.ExprLit({ lit: literal })

const usize = (value: number): Ast.Expr =>
  lit(new Ast.LitInt({ value: new CoreLiteral.IntegerLiteral({ value: BigInt(value) }) }))

const binding = (name: Identifier.Identifier, mutable = false): Ast.Pat =>
  mutable ? new Ast.PatIdent({ ident: name, mutable }) : new Ast.PatIdent({ ident: name })

const closure = (inputs: ReadonlyArray<Ast.Pat>, body: Ast.Expr): Ast.Expr =>
  new Ast.ExprClosure({ inputs: Array.map(inputs, (pat) => new Ast.ClosureParam({ pat })), body })

const block = (stmts: ReadonlyArray<Ast.Stmt>): Ast.Block => new Ast.Block({ stmts })

const statement = (expr: Ast.Expr): Ast.Stmt => new Ast.StmtExpr({ expr, semi: true })

// A body that needs statements becomes a block ending in its value.
const body = (lowered: Lowerer.Lowered<Ast.Stmt, Ast.Expr>): Ast.Expr =>
  Array.match(lowered.statements, {
    onEmpty: () => lowered.value,
    onNonEmpty: (statements) =>
      new Ast.ExprBlock({ block: block([...statements, new Ast.StmtExpr({ expr: lowered.value, semi: false })]) })
  })

// Iterating a sequence by value without consuming it: copies of `Copy`
// elements, clones of the rest.
const elements = (source: Ast.Expr, element: Type.Type): Ast.Expr =>
  method(method(source, "iter"), Type.isScalar(element) ? "copied" : "cloned")

const elementOf = (expr: Abstract.Expr): Type.Type => {
  const type = Abstract.typeOf(expr)
  return Type.isSequence(type) ? type.element : type
}

// Types and literals ------------------------------------------------------------

const intSuffix = (type: Type.Type): Option.Option<Ast.IntSuffix> =>
  Match.value(type).pipe(
    Match.tag("UInt32", () => Option.some<Ast.IntSuffix>("u32")),
    Match.tag("Int64", () => Option.some<Ast.IntSuffix>("i64")),
    Match.orElse(() => Option.none())
  )

const isFloat = (type: Type.Type): boolean => Predicate.isTagged(type, "Float32") || Predicate.isTagged(type, "Float64")

const float = (value: number, type: Type.Type): Ast.Expr => {
  const magnitude = lit(
    Predicate.isTagged(type, "Float32")
      ? new Ast.LitFloat({ value: new CoreLiteral.FloatLiteral({ value: Math.abs(value) }), suffix: "f32" })
      : new Ast.LitFloat({ value: new CoreLiteral.FloatLiteral({ value: Math.abs(value) }) })
  )
  return value < 0 || Object.is(value, -0) ? new Ast.ExprUnary({ op: "-", expr: magnitude }) : magnitude
}

const integer = (value: bigint, type: Type.Type): Ast.Expr => {
  if (isFloat(type)) {
    return float(Number(value), type)
  }
  const magnitude = new CoreLiteral.IntegerLiteral({ value: value < 0n ? -value : value })
  const literal = lit(
    Option.match(intSuffix(type), {
      onNone: () => new Ast.LitInt({ value: magnitude }),
      onSome: (suffix) => new Ast.LitInt({ value: magnitude, suffix })
    })
  )
  return value < 0n ? new Ast.ExprUnary({ op: "-", expr: literal }) : literal
}

const lowerType = (type: Type.Type, lower: (type: Type.Type) => Ast.Type): Ast.Type =>
  Match.value(type).pipe(
    Match.tagsExhaustive({
      Bool: () => typeNamed("bool"),
      Int32: () => typeNamed("i32"),
      UInt32: () => typeNamed("u32"),
      Int64: () => typeNamed("i64"),
      Float32: () => typeNamed("f32"),
      Float64: () => typeNamed("f64"),
      String: () => typeNamed("String"),
      Array: (node): Ast.Type => new Ast.TypeArray({ elem: lower(node.element), len: usize(node.length) }),
      List: (node) => typeNamed("Vec", [lower(node.element)]),
      Optional: (node) => typeNamed("Option", [lower(node.element)]),
      Function: (node): Ast.Type =>
        new Ast.TypeBareFn({
          inputs: Array.map(node.parameters, (parameter) => new Ast.BareFnArg({ ty: lower(parameter) })),
          output: lower(node.result)
        })
    })
  )

const literal = (value: CoreLiteral.Literal, type: Type.Type): Ast.Expr =>
  Match.value(value).pipe(
    Match.tagsExhaustive({
      IntegerLiteral: (node) => integer(node.value, type),
      FloatLiteral: (node) => float(node.value, type),
      BooleanLiteral: (node) => lit(new Ast.LitBool({ value: node.value })),
      CharLiteral: (node) => lit(new Ast.LitChar({ value: node })),
      // `"…"` is a `&str`; the abstract `String` is owned.
      StringLiteral: (node): Ast.Expr =>
        new Ast.ExprCall({ func: named("String", "from"), args: [lit(new Ast.LitStr({ value: node }))] })
    })
  )

const zero = (type: Type.Type, zeroOf: (type: Type.Type) => Ast.Expr): Ast.Expr =>
  Match.value(type).pipe(
    Match.tag("Bool", () => lit(new Ast.LitBool({ value: false }))),
    Match.tag("Int32", "UInt32", "Int64", "Float32", "Float64", (node) => integer(0n, node)),
    Match.tag("String", () => new Ast.ExprCall({ func: named("String", "new"), args: [] })),
    Match.tag("List", () => new Ast.ExprCall({ func: named("Vec", "new"), args: [] })),
    Match.tag("Optional", () => named("None")),
    // `[x; n]` needs a `Copy` element; anything else is built per element.
    Match.tag("Array", (node): Ast.Expr =>
      Type.isScalar(node.element)
        ? new Ast.ExprRepeat({ expr: zeroOf(node.element), len: usize(node.length) })
        : new Ast.ExprCall({
            func: named("std", "array", "from_fn"),
            args: [closure([new Ast.PatWild({})], zeroOf(node.element))]
          })
    ),
    // No function has a zero value; lowering has already reported it.
    Match.tag("Function", () => new Ast.ExprCall({ func: named("Default", "default"), args: [] })),
    Match.exhaustive
  )

// A binding's type annotation, left out for closures, whose types Rust can't
// spell.
const annotate = (binder: Lowerer.Binder<Ast.Type>) =>
  Predicate.isTagged(binder.type, "Function") ? {} : { ty: binder.lowered }

// Operations ------------------------------------------------------------------

type Context = Lowerer.OperationContext<Ast.Stmt, Ast.Expr, Ast.Type>

const names = (fn: Lowerer.LoweredLambda<Ast.Stmt, Ast.Expr, Ast.Type>) =>
  Array.map(fn.parameters, (parameter) => binding(parameter.name))

// `[T; N]::map` keeps an array an array; a list maps through an iterator.
const map = (node: Abstract.Map, context: Context): Option.Option<Ast.Expr> => {
  if (node.fn.parameters.length !== 1) {
    return Option.none()
  }
  const source = context.lower(node.source)
  const fn = context.lambda(node.fn)
  const mapped = closure(names(fn), body(fn.body))
  return Option.some(
    Predicate.isTagged(Abstract.typeOf(node.source), "Array")
      ? method(source, "map", [mapped])
      : method(
          method(elements(source, elementOf(node.source)), "map", [mapped]),
          "collect",
          [],
          context.type(Abstract.typeOf(node))
        )
  )
}

// `filter`'s closure takes `&T`, so `|&x|` gives it a `T` only for `Copy`
// elements; anything else falls back to a loop.
const filter = (node: Abstract.Filter, context: Context): Option.Option<Ast.Expr> => {
  const element = elementOf(node.source)
  if (node.predicate.parameters.length !== 1 || !Type.isScalar(element)) {
    return Option.none()
  }
  const source = context.lower(node.source)
  const fn = context.lambda(node.predicate)
  const predicate = closure(
    Array.map(fn.parameters, (parameter) => new Ast.PatReference({ mutable: false, pat: binding(parameter.name) })),
    body(fn.body)
  )
  return Option.some(
    method(method(elements(source, element), "filter", [predicate]), "collect", [], context.type(Abstract.typeOf(node)))
  )
}

const fold = (node: Abstract.Fold, context: Context): Option.Option<Ast.Expr> => {
  if (node.fn.parameters.length !== 2) {
    return Option.none()
  }
  const [source, initial] = context.lowerAll([node.source, node.initial])
  const fn = context.lambda(node.fn)
  return Option.map(
    Option.all([Option.fromUndefinedOr(source), Option.fromUndefinedOr(initial)]),
    ([firstExpr, secondExpr]) =>
      method(elements(firstExpr, elementOf(node.source)), "fold", [secondExpr, closure(names(fn), body(fn.body))])
  )
}

// Statements ------------------------------------------------------------------

/**
 * The Rust {@link Lowerer.Lowerer}. `map`, `filter` (of `Copy` elements) and
 * `fold` become iterator chains, collected eagerly; `iterate` becomes a `for`
 * loop, Rust's idiom for effects.
 *
 * @example
 * ```ts
 * import * as Capability from "@thomasfosterau/effect-codegen/Capability"
 * import * as Ast from "@thomasfosterau/effect-codegen-abstract/Ast"
 * import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
 * import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
 * import * as Rust from "@thomasfosterau/effect-codegen-rust/Lowering"
 * import * as Effect from "effect/Effect"
 *
 * const xs = Ast.variable("xs", Type.array(Type.float32, 4))
 * const x = Ast.variable("x", Type.float32)
 * const doubled = Ast.map(xs, Ast.lambda([x], Ast.mul(x, Ast.float(2, Type.float32))))
 *
 * // `xs.map(|x| x * 2.0f32)`, given an expression for `xs`
 * declare const xsInRust: import("@thomasfosterau/effect-codegen-rust/Ast").Expr
 * Lowering.lower(Rust.lowerer, doubled, { bindings: [[xs, xsInRust]] }).pipe(
 *   Effect.provideService(Capability.Capabilities, Rust.capabilities)
 * )
 * ```
 *
 * @since 0.0.0
 * @category lowering
 */
export const lowerer: Lowerer.Lowerer<Ast.Stmt, Ast.Expr, Ast.Type> = {
  language: Ident.rules.language,
  identifier: Ident.make,
  type: lowerType,
  variable: reference,
  literal,
  zero: (type, zeroOf) => zero(type, zeroOf),
  lambda: (fn) =>
    new Ast.ExprClosure({
      inputs: Array.map(
        fn.parameters,
        (parameter) => new Ast.ClosureParam({ pat: binding(parameter.name), ...annotate(parameter) })
      ),
      body: body(fn.body)
    }),
  call: (func, args) => new Ast.ExprCall({ func, args }),
  index: (expr, index) => new Ast.ExprIndex({ expr, index: new Ast.ExprCast({ expr: index, ty: typeNamed("usize") }) }),
  unary: (op, expr) => new Ast.ExprUnary({ op, expr }),
  binary: (op, left, right) => new Ast.ExprBinary({ left, op, right }),
  conditional: (cond, whenTrue, whenFalse) =>
    new Ast.ExprIf({
      cond,
      thenBranch: block([new Ast.StmtExpr({ expr: whenTrue, semi: false })]),
      elseBranch: block([new Ast.StmtExpr({ expr: whenFalse, semi: false })])
    }),
  let: (binder, expr) =>
    new Ast.Local({ pat: binding(binder.name), ...annotate(binder), init: new Ast.LocalInit({ expr }) }),
  var: (binder, value) =>
    Option.match(value, {
      onNone: () => new Ast.Local({ pat: binding(binder.name, true), ...annotate(binder) }),
      onSome: (expr) =>
        new Ast.Local({ pat: binding(binder.name, true), ...annotate(binder), init: new Ast.LocalInit({ expr }) })
    }),
  assign: (left, right) => statement(new Ast.ExprAssign({ left, right })),
  forEach: (binder, source, stmts) =>
    new Ast.StmtExpr({
      expr: new Ast.ExprForLoop({ pat: binding(binder.name), expr: elements(source, binder.type), body: block(stmts) }),
      semi: false
    }),
  forRange: (binder, count, stmts) =>
    new Ast.StmtExpr({
      expr: new Ast.ExprForLoop({
        pat: binding(binder.name),
        expr: new Ast.ExprRange({ start: integer(0n, Type.int32), end: integer(BigInt(count), Type.uint32) }),
        body: block(stmts)
      }),
      semi: false
    }),
  if: (cond, whenTrue, whenFalse) =>
    new Ast.StmtExpr({
      expr: Array.match(whenFalse, {
        onEmpty: () => new Ast.ExprIf({ cond, thenBranch: block(whenTrue) }),
        onNonEmpty: (stmts) => new Ast.ExprIf({ cond, thenBranch: block(whenTrue), elseBranch: block(stmts) })
      }),
      semi: false
    }),
  append: (list, value) => statement(method(list, "push", [value])),
  expression: statement,
  operations: {
    Map: map,
    Filter: filter,
    Fold: fold,
    Iterate: () => Option.none()
  }
}
