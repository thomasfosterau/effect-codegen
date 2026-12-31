// Lowers each abstract operation to Swift, idiomatically and through the loop
// fallback, and runs both with swiftc to check they compute the same values.
import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
import * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import type * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Swift from "@thomasfosterau/effect-codegen-swift/Lowering"
import * as Printer from "@thomasfosterau/effect-codegen-swift/Printer"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { ref } from "./utils/build.ts"
import { expectOutput } from "./utils/swiftc.ts"

const declining = Lowerer.declining(Swift.lowerer)

// A free variable the test declares in Swift as `let name: type = init`.
interface Input {
  readonly variable: Abstract.Variable
  readonly type: string
  readonly init: string
}

const input = (name: string, type: Type.Type, swiftType: string, init: string): Input => ({
  variable: Abstract.variable(name, type),
  type: swiftType,
  init
})

const options = (inputs: ReadonlyArray<Input>) => ({
  bindings: Array.map(inputs, (item) => [item.variable, ref(item.variable.hint)] as const),
  reserved: Array.map(inputs, (item) => item.variable.hint)
})

const lower = (
  lowerer: Lowerer.Lowerer<Ast.Stmt, Ast.Expr, Ast.Type>,
  expr: Abstract.Expr,
  inputs: ReadonlyArray<Input>
) =>
  Lowering.lower(lowerer, expr, options(inputs)).pipe(
    Effect.provideService(Capability.Capabilities, Swift.capabilities)
  )

const printStatements = (statements: ReadonlyArray<Ast.Stmt>): string =>
  CorePrinter.print(Doc.join(Array.map(statements, Printer.stmt), Doc.hardline), { width: 100 })

// The statements, then the value.
const print = ({ statements, value }: Lowerer.Lowered<Ast.Stmt, Ast.Expr>): string =>
  [printStatements(statements), CorePrinter.print(Printer.expr(value), { width: 100 })].join("\n").trim()

const xs = input("xs", Type.array(Type.float32, 4), "[Float]", "[1.0, -2.0, 3.0, 0.5]")
const ns = input("ns", Type.list(Type.int32), "[Int32]", "[3, 1, 4, 1, 5]")
const words = input("words", Type.list(Type.string), "[String]", '["a", "bb"]')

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
    name: "filter",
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
const each = Abstract.iterate(ns.variable, Abstract.lambda([secondVariable], Abstract.call(log, [secondVariable])))

const iterate = (lowerer: Lowerer.Lowerer<Ast.Stmt, Ast.Expr, Ast.Type>) =>
  Lowering.lowerStatements(lowerer, [each], {
    bindings: [
      [ns.variable, ref("ns")],
      [log, ref("log")]
    ]
  }).pipe(Effect.provideService(Capability.Capabilities, Swift.capabilities), Effect.map(printStatements))

describe("Lowering", () => {
  describe.each(cases)("$name", ({ expr, inputs }) => {
    it.effect("lowers idiomatically", ({ expect }) =>
      Effect.map(lower(Swift.lowerer, expr, inputs), (lowered) => expect(print(lowered)).toMatchSnapshot())
    )

    it.effect("lowers through the loop fallback", ({ expect }) =>
      Effect.map(lower(declining, expr, inputs), (lowered) => expect(print(lowered)).toMatchSnapshot())
    )
  })

  it.effect("lowers iterate to forEach", ({ expect }) =>
    Effect.map(iterate(Swift.lowerer), (statements) => expect(statements).toMatchSnapshot())
  )

  it.effect("lowers iterate through the loop fallback", ({ expect }) =>
    Effect.map(iterate(declining), (statements) => expect(statements).toMatchSnapshot())
  )
})

// Every case, idiomatic and fallback, in one program: each in its own `do`
// block, printing its value.
const program = Effect.fn("program")(function* () {
  const values = yield* Effect.forEach(
    Array.flatMap(cases, ({ expr, inputs }) =>
      Array.map([Swift.lowerer, declining], (lowerer) => ({ lowerer, expr, inputs }))
    ),
    ({ lowerer, expr, inputs }) =>
      Effect.map(lower(lowerer, expr, inputs), (lowered) =>
        [
          "do {",
          ...Array.map(inputs, (item) => `let ${item.variable.hint}: ${item.type} = ${item.init}`),
          printStatements(lowered.statements),
          `print(${CorePrinter.print(Printer.expr(lowered.value), { width: 100 })})`,
          "}"
        ].join("\n")
      ),
    { concurrency: 1 }
  )
  const effects = yield* Effect.forEach(
    [Swift.lowerer, declining],
    (lowerer) =>
      Effect.map(iterate(lowerer), (loop) =>
        [
          "do {",
          "let ns: [Int32] = [7]",
          'let log = { (n: Int32) -> Bool in print("logged", n); return true }',
          loop,
          "}"
        ].join("\n")
      ),
    { concurrency: 1 }
  )

  return [...values, ...effects].join("\n")
})

layer(NodeServices.layer)("Lowering under swiftc", (swiftc) => {
  swiftc.effect("computes the same values both ways", () =>
    Effect.flatMap(program(), (source) =>
      expectOutput(
        source,
        [...Array.flatMap(cases, ({ expected }) => [expected, expected]), "logged 7", "logged 7", ""].join("\n")
      )
    )
  )
})
