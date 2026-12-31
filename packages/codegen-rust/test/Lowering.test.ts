// Lowers each abstract operation to Rust, idiomatically and through the loop
// fallback, and runs both with rustc to check they compute the same values.
import { describe, it } from "@effect/vitest"
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
import * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as Rust from "@thomasfosterau/effect-codegen-rust/Lowering"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { variable } from "./support/build.ts"
import { compileErrors, describeRustc, evaluateBytes } from "./support/rustc.ts"

const declining = Lowerer.declining(Rust.lowerer)

// A free variable the test declares in Rust as `name: type = init`.
interface Input {
  readonly variable: Abstract.Variable
  readonly type: string
  readonly init: string
}

const input = (name: string, type: Type.Type, rustType: string, init: string): Input => ({
  variable: Abstract.variable(name, type),
  type: rustType,
  init
})

const lower = (
  lowerer: Lowerer.Lowerer<Ast.Stmt, Ast.Expr, Ast.Type>,
  expr: Abstract.Expr,
  inputs: ReadonlyArray<Input>
) =>
  Lowering.lower(lowerer, expr, {
    bindings: Array.map(inputs, (item) => [item.variable, variable(item.variable.hint)] as const),
    reserved: Array.map(inputs, (item) => item.variable.hint)
  }).pipe(Effect.provideService(Capability.Capabilities, Rust.capabilities))

// The lowered statements and value as one block expression.
const print = (lowered: Lowerer.Lowered<Ast.Stmt, Ast.Expr>): string =>
  Printer.print(
    RustPrinter.expr(
      Array.match(lowered.statements, {
        onEmpty: () => lowered.value,
        onNonEmpty: (statements) =>
          new Ast.ExprBlock({
            block: new Ast.Block({ stmts: [...statements, new Ast.StmtExpr({ expr: lowered.value, semi: false })] })
          })
      })
    ),
    { width: 100, indentWidth: 4 }
  )

const xs = input("xs", Type.array(Type.float32, 4), "[f32; 4]", "[1.0, -2.0, 3.0, 0.5]")
const ns = input("ns", Type.list(Type.int32), "Vec<i32>", "vec![3, 1, 4, 1, 5]")
const words = input("words", Type.list(Type.string), "Vec<String>", 'vec!["a".to_string(), "bb".to_string()]')

const firstVariable = Abstract.variable("x", Type.float32)
const secondVariable = Abstract.variable("n", Type.int32)
const acc = Abstract.variable("acc", Type.float32)
const word = Abstract.variable("word", Type.string)

const cases: ReadonlyArray<{
  readonly name: string
  readonly expr: Abstract.Expr
  readonly inputs: ReadonlyArray<Input>
  readonly expected: string
}> = [
  {
    name: "map over an array",
    expr: Abstract.map(
      xs.variable,
      Abstract.lambda([firstVariable], Abstract.mul(firstVariable, Abstract.float(2, Type.float32)))
    ),
    inputs: [xs],
    expected: "[2.0, -4.0, 6.0, 1.0]"
  },
  {
    name: "map over a list",
    expr: Abstract.map(ns.variable, Abstract.lambda([secondVariable], Abstract.add(secondVariable, Abstract.int(1)))),
    inputs: [ns],
    expected: "[4, 2, 5, 2, 6]"
  },
  {
    name: "filter of copied elements",
    expr: Abstract.filter(
      ns.variable,
      Abstract.lambda([secondVariable], Abstract.binary(secondVariable, ">", Abstract.int(1)))
    ),
    inputs: [ns],
    expected: "[3, 4, 5]"
  },
  {
    name: "filter of cloned elements, which falls back to a loop",
    expr: Abstract.filter(words.variable, Abstract.lambda([word], Abstract.binary(word, "!=", Abstract.string("a")))),
    inputs: [words],
    expected: '["bb"]'
  },
  {
    name: "fold",
    expr: Abstract.fold(
      xs.variable,
      Abstract.float(0, Type.float32),
      Abstract.lambda([acc, firstVariable], Abstract.add(acc, firstVariable))
    ),
    inputs: [xs],
    expected: "2.5"
  },
  {
    name: "a fold of a map, which hoists the map's loop",
    expr: Abstract.fold(
      Abstract.map(xs.variable, Abstract.lambda([firstVariable], Abstract.mul(firstVariable, firstVariable))),
      Abstract.float(0, Type.float32),
      Abstract.lambda([acc, firstVariable], Abstract.add(acc, firstVariable))
    ),
    inputs: [xs],
    expected: "14.25"
  }
]

const log = Abstract.variable("log", Type.fn([Type.int32], Type.bool))

// `iterate` calling `log` on each element, as a Rust block.
const iterate = (lowerer: Lowerer.Lowerer<Ast.Stmt, Ast.Expr, Ast.Type>) =>
  Lowering.lowerStatements(
    lowerer,
    [Abstract.iterate(ns.variable, Abstract.lambda([secondVariable], Abstract.call(log, [secondVariable])))],
    {
      bindings: [
        [ns.variable, variable("ns")],
        [log, variable("log")]
      ]
    }
  ).pipe(
    Effect.provideService(Capability.Capabilities, Rust.capabilities),
    Effect.map((statements) => Printer.print(RustPrinter.block(new Ast.Block({ stmts: statements }))))
  )

describe("Lowering", () => {
  describe.each(cases)("$name", ({ expr, inputs }) => {
    it.effect("lowers idiomatically", (ctx) =>
      Effect.map(lower(Rust.lowerer, expr, inputs), (lowered) => ctx.expect(print(lowered)).toMatchSnapshot())
    )

    it.effect("lowers through the loop fallback", (ctx) =>
      Effect.map(lower(declining, expr, inputs), (lowered) => ctx.expect(print(lowered)).toMatchSnapshot())
    )
  })

  it.effect("lowers iterate to a for loop", (ctx) =>
    Effect.map(iterate(Rust.lowerer), (block) => ctx.expect(block).toMatchSnapshot())
  )

  it.effect("fails on a type the target lacks", (ctx) =>
    Lowering.lower(Rust.lowerer, Abstract.zero(Type.list(Type.int64))).pipe(
      Effect.provideService(Capability.Capabilities, Capability.allExcept(["int64", "growableSequences"])),
      Effect.flip,
      Effect.map((error) =>
        ctx
          .expect(Array.map(error.failures, (failure) => failure.message))
          .toEqual(["Rust lacks growableSequences: the type List", "Rust lacks int64: the type Int64"])
      )
    )
  )
})

// Every case, idiomatic and fallback, in one program: each prints its value
// with `{:?}`.
describeRustc("Lowering output", () => {
  const program = Effect.forEach(
    Array.flatMap(cases, ({ expr, inputs }) =>
      Array.map([Rust.lowerer, declining], (lowerer) => ({ lowerer, expr, inputs }))
    ),
    ({ lowerer, expr, inputs }) =>
      Effect.map(lower(lowerer, expr, inputs), (lowered) => {
        const declarations = Array.map(
          inputs,
          (item) => `let ${item.variable.hint}: ${item.type} = ${item.init};`
        ).join(" ")
        return `format!("{:?}", { ${declarations} ${print(lowered)} }).as_bytes()`
      }),
    { concurrency: 1 }
  )

  it.effect("computes the same values both ways", (ctx) =>
    Effect.gen(function* () {
      const exprs = yield* program
      const decoder = new TextDecoder()
      const values = Array.map(yield* Effect.tryPromise({ try: () => evaluateBytes(exprs), catch: String }), (bytes) =>
        decoder.decode(bytes)
      )
      ctx.expect(values).toEqual(Array.flatMap(cases, ({ expected }) => [expected, expected]))
    })
  )

  it.effect("type-checks iterate's loop", (ctx) =>
    Effect.gen(function* () {
      const body = yield* iterate(declining)
      const errors = yield* Effect.tryPromise({
        try: () => compileErrors(`pub fn each(ns: Vec<i32>, log: fn(i32) -> bool) ${body}`),
        catch: String
      })
      ctx.expect(errors).toEqual(Option.none())
    })
  )
})
