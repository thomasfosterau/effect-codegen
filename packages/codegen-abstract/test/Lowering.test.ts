import { describe, it } from "@effect/vitest"
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Ast from "@thomasfosterau/effect-codegen-abstract/Ast"
import * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"

// A pseudo-language whose statements and expressions are text, so tests read
// what the driver did. Its operations are idiomatic only for `Map`.
const rules: Identifier.Rules = {
  language: "Text",
  start: Identifier.asciiStart,
  continue: Identifier.asciiContinue,
  reserved: HashSet.make("let", "var", "if"),
  escape: Identifier.noEscape
}

const block = (statements: ReadonlyArray<string>) => `{ ${statements.join(" ")} }`

const text: Lowerer.Lowerer<string, string, string> = {
  language: "Text",
  identifier: (name) => Identifier.make(rules, name),
  type: (type, lower) => (Type.isSequence(type) ? `${type._tag}<${lower(type.element)}>` : type._tag.toLowerCase()),
  variable: (name) => name.text,
  literal: (literal) => String(literal.value),
  zero: (type, _zero, lower) => `zero<${lower(type)}>`,
  lambda: (fn) =>
    `(${Array.map(fn.parameters, (parameter) => parameter.name.text).join(", ")}) => ${block([...fn.body.statements, fn.body.value])}`,
  call: (callee, args) => `${callee}(${args.join(", ")})`,
  index: (sequence, index) => `${sequence}[${index}]`,
  unary: (operator, operand) => `${operator}${operand}`,
  binary: (operator, left, right) => `(${left} ${operator} ${right})`,
  conditional: (condition, whenTrue, whenFalse) => `(${condition} ? ${whenTrue} : ${whenFalse})`,
  let: (binder, value) => `let ${binder.name.text}: ${binder.lowered} = ${value};`,
  var: (binder, value) =>
    Option.match(value, {
      onNone: () => `var ${binder.name.text}: ${binder.lowered};`,
      onSome: (innerValue) => `var ${binder.name.text}: ${binder.lowered} = ${innerValue};`
    }),
  assign: (target, value) => `${target} = ${value};`,
  forEach: (binder, source, body) => `for ${binder.name.text} in ${source} ${block(body)}`,
  forRange: (binder, count, body) => `for ${binder.name.text} < ${count} ${block(body)}`,
  if: (condition, whenTrue, whenFalse) =>
    Array.match(whenFalse, {
      onEmpty: () => `if ${condition} ${block(whenTrue)}`,
      onNonEmpty: (statements) => `if ${condition} ${block(whenTrue)} else ${block(statements)}`
    }),
  append: (list, value) => `${list}.append(${value});`,
  expression: (expr) => `${expr};`,
  operations: {
    Map: (node, context) => {
      const source = context.lower(node.source)
      const fn = context.lambda(node.fn)
      return Option.some(`${source}.map(${text.lambda(fn)})`)
    },
    Filter: () => Option.none(),
    Fold: () => Option.none(),
    Iterate: () => Option.none()
  }
}

const everything = Capability.allExcept([])

const lower = (
  expr: Ast.Expr,
  options: Lowering.Options<string> = {},
  lowerer: Lowerer.Lowerer<string, string, string> = text,
  capabilities: Capability.CapabilitySet = everything
) => Lowering.lower(lowerer, expr, options).pipe(Effect.provideService(Capability.Capabilities, capabilities))

// `fold` always hoists here: its handler declines.
const sum = (source: Ast.Variable) => {
  const acc = Ast.variable("acc", Type.int32)
  const variable = Ast.variable("x", Type.int32)
  return Ast.fold(source, Ast.int(0), Ast.lambda([acc, variable], Ast.add(acc, variable)))
}

const xs = Ast.variable("xs", Type.list(Type.int32))
const next = Ast.variable("next", Type.fn([], Type.int32))
const bindings = [
  [xs, "xs"],
  [next, "next"]
] as const

describe("Lowering", () => {
  describe("names", () => {
    it.effect("keeps hints, and numbers a hint already taken", (ctx) =>
      Effect.gen(function* () {
        const firstVariable = Ast.variable("x", Type.int32)
        const secondVariable = Ast.variable("x", Type.int32)
        const statements = yield* Lowering.lowerStatements(text, [
          Ast.define(firstVariable, Ast.int(1)),
          Ast.define(secondVariable, firstVariable)
        ]).pipe(Effect.provideService(Capability.Capabilities, everything))
        ctx.expect(statements).toEqual(["let x: int32 = 1;", "let x1: int32 = x;"])
      })
    )

    it.effect("never reuses a reserved name, so a binding can't capture an outer one", (ctx) =>
      Effect.gen(function* () {
        const variable = Ast.variable("xs", Type.int32)
        const lowered = yield* lower(Ast.map(xs, Ast.lambda([variable], Ast.add(variable, Ast.int(1)))), {
          bindings,
          reserved: ["xs"]
        })
        ctx.expect(lowered.value).toBe("xs.map((xs1) => { (xs1 + 1) })")
      })
    )

    it.effect("makes a valid name from a hint the language refuses", (ctx) =>
      Effect.gen(function* () {
        const statements = yield* Lowering.lowerStatements(text, [
          Ast.define(Ast.variable("let", Type.int32), Ast.int(1)),
          Ast.define(Ast.variable("my value", Type.int32), Ast.int(2)),
          Ast.define(Ast.variable("2nd", Type.int32), Ast.int(3))
        ]).pipe(Effect.provideService(Capability.Capabilities, everything))
        ctx.expect(statements).toEqual(["let let_: int32 = 1;", "let my_value: int32 = 2;", "let _2nd: int32 = 3;"])
      })
    )
  })

  describe("hoisting", () => {
    it.effect("places a fallback's loop before the value", (ctx) =>
      Effect.gen(function* () {
        ctx.expect(yield* lower(sum(xs), { bindings })).toEqual({
          statements: ["var acc: int32 = 0;", "for x in xs { acc = (acc + x); }"],
          value: "acc"
        })
      })
    )

    it.effect("binds an earlier call to a temporary before a later operand's loop", (ctx) =>
      Effect.gen(function* () {
        ctx.expect(yield* lower(Ast.add(Ast.call(next, []), sum(xs)), { bindings })).toEqual({
          statements: ["let tmp: int32 = next();", "var acc: int32 = 0;", "for x in xs { acc = (acc + x); }"],
          value: "(tmp + acc)"
        })
      })
    )

    it.effect("leaves a later call in place", (ctx) =>
      Effect.gen(function* () {
        const lowered = yield* lower(Ast.add(sum(xs), Ast.call(next, [])), { bindings })
        ctx.expect(lowered.value).toBe("(acc + next())")
        ctx.expect(lowered.statements).toHaveLength(2)
      })
    )

    it.effect("keeps `&&` short-circuiting when its right operand hoists", (ctx) =>
      Effect.gen(function* () {
        const flag = Ast.variable("flag", Type.bool)
        const lowered = yield* lower(Ast.and(flag, Ast.binary(sum(xs), ">", Ast.int(0))), {
          bindings: [...bindings, [flag, "flag"]]
        })
        ctx.expect(lowered).toEqual({
          statements: [
            "var result: bool = flag;",
            "if result { var acc: int32 = 0; for x in xs { acc = (acc + x); } result = (acc > 0); }"
          ],
          value: "result"
        })
      })
    )

    it.effect("runs `||`'s hoisted right operand only when the left is false", (ctx) =>
      Effect.gen(function* () {
        const flag = Ast.variable("flag", Type.bool)
        const lowered = yield* lower(Ast.or(flag, Ast.binary(sum(xs), ">", Ast.int(0))), {
          bindings: [...bindings, [flag, "flag"]]
        })
        ctx.expect(lowered.statements[1]).toMatch(/^if !result \{/)
      })
    )

    it.effect("evaluates only the taken branch of a conditional that hoists", (ctx) =>
      Effect.gen(function* () {
        const flag = Ast.variable("flag", Type.bool)
        const lowered = yield* lower(Ast.conditional(flag, sum(xs), Ast.int(0)), {
          bindings: [...bindings, [flag, "flag"]]
        })
        ctx.expect(lowered).toEqual({
          statements: [
            "var result: int32;",
            "if flag { var acc: int32 = 0; for x in xs { acc = (acc + x); } result = acc; } else { result = 0; }"
          ],
          value: "result"
        })
      })
    )

    it.effect("keeps a lambda body's statements inside the lambda", (ctx) =>
      Effect.gen(function* () {
        const row = Ast.variable("row", Type.list(Type.int32))
        const rows = Ast.variable("rows", Type.list(Type.list(Type.int32)))
        const lowered = yield* lower(Ast.map(rows, Ast.lambda([row], sum(row))), { bindings: [[rows, "rows"]] })
        ctx.expect(lowered).toEqual({
          statements: [],
          value: "rows.map((row) => { var acc: int32 = 0; for x in row { acc = (acc + x); } acc })"
        })
      })
    )
  })

  describe("fallbacks", () => {
    it.effect("desugars every operation when the handlers decline", (ctx) =>
      Effect.gen(function* () {
        const variable = Ast.variable("x", Type.int32)
        const ys = Ast.variable("ys", Type.array(Type.int32, 3))
        const statements = yield* Lowering.lowerStatements(
          Lowerer.declining(text),
          [
            Ast.define(
              Ast.variable("mappedList", Type.list(Type.int32)),
              Ast.map(xs, Ast.lambda([variable], Ast.mul(variable, variable)))
            ),
            Ast.define(
              Ast.variable("mappedArray", Type.array(Type.int32, 3)),
              Ast.map(ys, Ast.lambda([variable], Ast.mul(variable, variable)))
            ),
            Ast.define(
              Ast.variable("kept", Type.list(Type.int32)),
              Ast.filter(xs, Ast.lambda([variable], Ast.binary(variable, ">", Ast.int(0))))
            ),
            Ast.iterate(xs, Ast.lambda([variable], Ast.call(next, [])))
          ],
          { bindings: [...bindings, [ys, "ys"]] }
        ).pipe(Effect.provideService(Capability.Capabilities, everything))
        ctx.expect(statements).toMatchSnapshot()
      })
    )

    it.effect("drops what a declining handler lowered", (ctx) =>
      Effect.gen(function* () {
        const declinesLate: Lowerer.Lowerer<string, string, string> = {
          ...text,
          operations: {
            ...text.operations,
            Fold: (node, context) => {
              context.lower(node.source)
              context.lower(node.initial)
              return Option.none()
            }
          }
        }
        const outer = Ast.variable("outer", Type.list(Type.int32))
        const lowered = yield* lower(
          Ast.fold(
            sum(outer),
            Ast.int(0),
            Ast.lambda([Ast.variable("a", Type.int32), Ast.variable("b", Type.int32)], Ast.int(0))
          ),
          { bindings: [[outer, "outer"]] },
          declinesLate
        )
        // One loop for the inner fold, not two.
        ctx.expect(Array.filter(lowered.statements, (statement) => statement.startsWith("for x"))).toHaveLength(1)
      })
    )
  })

  describe("errors", () => {
    it.effect("collects every failure", (ctx) =>
      Effect.gen(function* () {
        const missing = Ast.variable("missing", Type.int32)
        const variable = Ast.variable("s", Type.string)
        const error = yield* lower(
          Ast.add(
            missing,
            Ast.fold(
              Ast.filter(xs, Ast.lambda([variable], Ast.bool(true))),
              Ast.string("a"),
              Ast.lambda([variable, variable], variable)
            )
          ),
          { bindings },
          Lowerer.declining(text),
          Capability.make(["closures"])
        ).pipe(Effect.flip)
        ctx
          .expect(Array.map(error.failures, (failure) => failure.message))
          .toEqual([
            'the free variable "missing" has no binding',
            "Text lacks growableSequences: the type List",
            "Text lacks strings: the type String",
            "Text lacks growableSequences: appending to a list"
          ])
      })
    )
  })
})
