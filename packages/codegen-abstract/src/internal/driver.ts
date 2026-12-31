// The tree walk behind `Lowering`. One driver lowers one tree: it owns the
// names given so far and the failures found so far. Hoisted statements go to
// the buffer each call is handed, so the caller decides where they land.
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as HashSet from "effect/HashSet"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Ast from "../Ast.ts"
import type * as Lowerer from "../Lowerer.ts"
import * as Type from "../Type.ts"
import * as Desugar from "./desugar.ts"

// The capability each type needs, if any.
const typeCapability = (type: Type.Type): Option.Option<Capability.Capability> =>
  Match.value(type._tag).pipe(
    Match.when("String", () => Option.some<Capability.Capability>("strings")),
    Match.when("Int64", () => Option.some<Capability.Capability>("int64")),
    Match.when("List", () => Option.some<Capability.Capability>("growableSequences")),
    Match.when("Optional", () => Option.some<Capability.Capability>("optionals")),
    Match.when("Function", () => Option.some<Capability.Capability>("closures")),
    Match.orElse(() => Option.none())
  )

const children = (type: Type.Type): ReadonlyArray<Type.Type> =>
  Match.value(type).pipe(
    Match.tag("Array", "List", "Optional", (target) => [target.element]),
    Match.tag("Function", (target) => [...target.parameters, target.result]),
    Match.orElse(() => [])
  )

// A name the language's rules can't take as given, made into one they can.
const sanitize = (hint: string): string => {
  const plain = hint.replaceAll(/[^A-Za-z0-9_]/g, "_")
  return plain === "" ? "v" : /^[0-9]/.test(plain) ? `_${plain}` : plain
}

export class Driver<Stmt, Expr, Ty, F> {
  readonly failures: Array<Capability.Unsupported | F> = []
  private used: HashSet.HashSet<string>
  private names = HashMap.empty<number, Lowerer.Binder<Ty>>()
  private readonly bindings: HashMap.HashMap<number, Expr>
  private readonly lowerer: Lowerer.Lowerer<Stmt, Expr, Ty>
  private readonly capabilities: Capability.CapabilitySet
  private readonly unbound: (hint: string) => F

  constructor(
    lowerer: Lowerer.Lowerer<Stmt, Expr, Ty>,
    capabilities: Capability.CapabilitySet,
    bindings: ReadonlyArray<readonly [Ast.Variable, Expr]>,
    reserved: Iterable<string>,
    unbound: (hint: string) => F
  ) {
    this.lowerer = lowerer
    this.capabilities = capabilities
    this.unbound = unbound
    this.bindings = HashMap.fromIterable(Array.map(bindings, ([variable, expr]) => [variable.id, expr] as const))
    this.used = HashSet.fromIterable(reserved)
  }

  // Failures -----------------------------------------------------------------

  private fail(failure: Capability.Unsupported | F): void {
    const key = failure instanceof Capability.Unsupported ? failure.message : String(failure)
    if (
      !Array.some(
        this.failures,
        (candidate) => (candidate instanceof Capability.Unsupported ? candidate.message : String(candidate)) === key
      )
    ) {
      this.failures.push(failure)
    }
  }

  private require(capability: Capability.Capability, reason: string): void {
    if (!this.capabilities[capability]) {
      this.fail(new Capability.Unsupported({ language: this.lowerer.language, capability, reason }))
    }
  }

  // Names --------------------------------------------------------------------

  private identifier(candidate: string, suffix: number): Lowerer.Binder<Ty>["name"] {
    const text = suffix === 0 ? candidate : `${candidate}${suffix}`
    return Result.match(this.lowerer.identifier(text), {
      onFailure: () => this.identifier(`${candidate}_`, suffix),
      onSuccess: (id) => (HashSet.has(this.used, id.text) ? this.identifier(candidate, suffix + 1) : id)
    })
  }

  private fresh(hint: string, type: Type.Type): Lowerer.Binder<Ty> {
    const name = this.identifier(Result.isSuccess(this.lowerer.identifier(hint)) ? hint : sanitize(hint), 0)
    this.used = HashSet.add(this.used, name.text)
    return { name, type, lowered: this.type(type) }
  }

  // Gives `variable` a name of its own, which later references use.
  bind(variable: Ast.Variable): Lowerer.Binder<Ty> {
    const binder = this.fresh(variable.hint, variable.type)
    this.names = HashMap.set(this.names, variable.id, binder)
    return binder
  }

  // Types --------------------------------------------------------------------

  // Checks the type and its components once, then lowers it.
  readonly type = (type: Type.Type): Ty => {
    this.check(type)
    return this.lowerer.type(type, this.lowerType)
  }

  private readonly check = (type: Type.Type): void => {
    Option.map(typeCapability(type), (capability) => this.require(capability, `the type ${type._tag}`))
    Array.map(children(type), this.check)
  }

  private readonly lowerType = (type: Type.Type): Ty => this.lowerer.type(type, this.lowerType)

  private readonly zero = (type: Type.Type): Expr => {
    this.type(type)
    if (Predicate.isTagged(type, "Function")) {
      this.require("closures", "a function type has no zero value")
    }
    return this.lowerer.zero(type, this.zero, this.lowerType)
  }

  // Expressions --------------------------------------------------------------

  private variable(variable: Ast.Variable): Expr {
    return Option.match(HashMap.get(this.names, variable.id), {
      onSome: (binder) => this.lowerer.variable(binder.name),
      onNone: () =>
        Option.getOrElse(HashMap.get(this.bindings, variable.id), () => {
          this.fail(this.unbound(variable.hint))
          return this.lowerer.variable(this.fresh(variable.hint, variable.type).name)
        })
    })
  }

  // Lowers `expr`, adding the statements it needs to `out`.
  // The value is boxed: `Match` can't unify a bare type parameter.
  readonly expr = (expr: Ast.Expr, out: Array<Stmt>): Expr =>
    Match.value(expr).pipe(
      Match.tagsExhaustive({
        Variable: (node) => ({ value: this.variable(node) }),
        Literal: (node) => {
          this.type(node.type)
          return { value: this.lowerer.literal(node.value, node.type) }
        },
        Lambda: (node) => {
          this.require("closures", "a lambda")
          return { value: this.lowerer.lambda(this.lambda(node)) }
        },
        Call: (node) => {
          const lowered = this.all([node.callee, ...node.args], out)
          return { value: this.lowerer.call(Array.headNonEmpty(lowered), Array.tailNonEmpty(lowered)) }
        },
        Index: (node) => {
          const [sequence, index] = this.two(node.sequence, node.index, out)
          return { value: this.lowerer.index(sequence, index) }
        },
        Unary: (node) => ({ value: this.lowerer.unary(node.operator, this.expr(node.operand, out)) }),
        Binary: (node) => ({
          value: Array.contains(["&&", "||"], node.operator) ? this.logical(node, out) : this.arithmetic(node, out)
        }),
        Conditional: (node) => ({ value: this.conditional(node, out) }),
        Zero: (node) => ({ value: this.zero(node.type) }),
        Map: (node) => ({ value: this.operation(node, out, this.lowerer.operations.Map, Desugar.map) }),
        Filter: (node) => ({ value: this.operation(node, out, this.lowerer.operations.Filter, Desugar.filter) }),
        Fold: (node) => ({ value: this.operation(node, out, this.lowerer.operations.Fold, Desugar.fold) })
      })
    ).value

  // Lowers operands evaluated left to right. When a later operand hoists
  // statements, an earlier one with effects is bound to a temporary first,
  // so the hoisted statements can't run before it.
  readonly all = (exprs: Array.NonEmptyReadonlyArray<Ast.Expr>, out: Array<Stmt>): Array.NonEmptyArray<Expr> => {
    const lowered = Array.map(exprs, (expr) => {
      const statements: Array<Stmt> = []
      const value = this.expr(expr, statements)
      return { expr, statements, value }
    })
    return Array.map(lowered, ({ expr, statements, value }, index) => {
      out.push(...statements)
      const laterHoists = Array.some(Array.drop(lowered, index + 1), (later) =>
        Array.isReadonlyArrayNonEmpty(later.statements)
      )
      if (!laterHoists || !Ast.hasEffects(expr)) {
        return value
      }
      const temporary = this.fresh("tmp", Ast.typeOf(expr))
      out.push(this.lowerer.let(temporary, value))
      return this.lowerer.variable(temporary.name)
    })
  }

  private two(first: Ast.Expr, second: Ast.Expr, out: Array<Stmt>): readonly [Expr, Expr] {
    const lowered = this.all([first, second], out)
    return [Array.headNonEmpty(lowered), Array.lastNonEmpty(lowered)]
  }

  private arithmetic(node: Ast.Binary, out: Array<Stmt>): Expr {
    const [left, right] = this.two(node.left, node.right, out)
    return this.lowerer.binary(node.operator, left, right, Ast.typeOf(node.left))
  }

  // `a && b` whose `b` hoists becomes `var t = a; if t { …; t = b }`, so
  // `b`'s statements run only when `b` would be evaluated (`if !t` for `||`).
  private logical(node: Ast.Binary, out: Array<Stmt>): Expr {
    const left = this.expr(node.left, out)
    const statements: Array<Stmt> = []
    const right = this.expr(node.right, statements)
    if (Array.isReadonlyArrayEmpty(statements)) {
      return this.lowerer.binary(node.operator, left, right, Type.bool)
    }
    const result = this.fresh("result", Type.bool)
    const read = this.lowerer.variable(result.name)
    out.push(
      this.lowerer.var(result, Option.some(left)),
      this.lowerer.if(
        node.operator === "&&" ? read : this.lowerer.unary("!", read),
        [...statements, this.lowerer.assign(read, right)],
        []
      )
    )
    return this.lowerer.variable(result.name)
  }

  private conditional(node: Ast.Conditional, out: Array<Stmt>): Expr {
    const condition = this.expr(node.condition, out)
    const whenTrue: Array<Stmt> = []
    const whenFalse: Array<Stmt> = []
    const yes = this.expr(node.whenTrue, whenTrue)
    const no = this.expr(node.whenFalse, whenFalse)
    if (Array.isReadonlyArrayEmpty(whenTrue) && Array.isReadonlyArrayEmpty(whenFalse)) {
      return this.lowerer.conditional(condition, yes, no)
    }
    const result = this.fresh("result", Ast.typeOf(node))
    const read = this.lowerer.variable(result.name)
    out.push(
      this.lowerer.var(result, Option.none()),
      this.lowerer.if(
        condition,
        [...whenTrue, this.lowerer.assign(read, yes)],
        [...whenFalse, this.lowerer.assign(read, no)]
      )
    )
    return this.lowerer.variable(result.name)
  }

  lambda(fn: Ast.Lambda): Lowerer.LoweredLambda<Stmt, Expr, Ty> {
    const parameters = Array.map(fn.parameters, (parameter) => this.bind(parameter))
    const statements: Array<Stmt> = []
    const value = this.expr(fn.body, statements)
    return { parameters, body: { statements, value }, result: this.type(Ast.typeOf(fn.body)) }
  }

  // Operations ---------------------------------------------------------------

  // Runs the language's handler with its own buffer and failures, keeping
  // both only if it doesn't decline.
  private attempt<A>(
    handler: (context: Lowerer.OperationContext<Stmt, Expr, Ty>) => Option.Option<A>,
    out: Array<Stmt>
  ): Option.Option<A> {
    const statements: Array<Stmt> = []
    const failed = this.failures.length
    const result = handler({
      capabilities: this.capabilities,
      lower: (expr) => this.expr(expr, statements),
      lowerAll: (exprs) => Array.match(exprs, { onEmpty: () => [], onNonEmpty: (some) => this.all(some, statements) }),
      lambda: (fn) => this.lambda(fn),
      type: this.type
    })
    if (Option.isSome(result)) {
      out.push(...statements)
    } else {
      this.failures.splice(failed)
    }
    return result
  }

  private operation<N extends Ast.Map | Ast.Filter | Ast.Fold>(
    node: N,
    out: Array<Stmt>,
    handler: (node: N, context: Lowerer.OperationContext<Stmt, Expr, Ty>) => Option.Option<Expr>,
    desugar: (node: N) => Desugar.Desugared
  ): Expr {
    return Option.getOrElse(
      this.attempt((context) => handler(node, context), out),
      () => {
        const { statements, value } = desugar(node)
        Array.map(statements, (statement) => this.stmt(statement, out))
        return this.expr(value, out)
      }
    )
  }

  // Statements ---------------------------------------------------------------

  readonly block = (statements: ReadonlyArray<Ast.Stmt>): Array<Stmt> => {
    const out: Array<Stmt> = []
    Array.map(statements, (statement) => this.stmt(statement, out))
    return out
  }

  // Lowers `statement` into `out`, after the statements its operands hoist.
  readonly stmt = (statement: Ast.Stmt, out: Array<Stmt>): void =>
    Match.value(statement).pipe(
      Match.tagsExhaustive({
        Let: (node) => {
          const value = this.expr(node.value, out)
          out.push(this.lowerer.let(this.bind(node.variable), value))
        },
        Var: (node) => {
          const value = Option.map(Option.fromUndefinedOr(node.value), (expr) => this.expr(expr, out))
          out.push(this.lowerer.var(this.bind(node.variable), value))
        },
        Assign: (node) => {
          const [target, value] = this.two(node.target, node.value, out)
          out.push(this.lowerer.assign(target, value))
        },
        ForEach: (node) => {
          const source = this.expr(node.source, out)
          const binder = this.bind(node.variable)
          out.push(this.lowerer.forEach(binder, source, this.block(node.body)))
        },
        ForRange: (node) => {
          const binder = this.bind(node.variable)
          out.push(this.lowerer.forRange(binder, node.count, this.block(node.body)))
        },
        If: (node) => {
          const condition = this.expr(node.condition, out)
          out.push(this.lowerer.if(condition, this.block(node.whenTrue), this.block(node.whenFalse)))
        },
        Append: (node) => {
          this.require("growableSequences", "appending to a list")
          const [list, value] = this.two(node.list, node.value, out)
          out.push(this.lowerer.append(list, value))
        },
        Expression: (node) => {
          out.push(this.lowerer.expression(this.expr(node.expression, out)))
        },
        Iterate: (node) => {
          const handler = this.lowerer.operations.Iterate
          const lowered = this.attempt((context) => handler(node, context), out)
          Option.match(lowered, {
            onSome: (statements) => out.push(...statements),
            onNone: () => Array.map(Desugar.iterate(node), (stmt) => this.stmt(stmt, out))
          })
        }
      })
    )
}
