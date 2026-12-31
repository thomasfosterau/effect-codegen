// Lowers each abstract operation to C#, idiomatically and through the loop
// fallback, and runs both under Roslyn to check they compute the same values.
import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
import * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import type * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as CSharp from "@thomasfosterau/effect-codegen-csharp/Lowering"
import * as Printer from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { ref } from "./utils/Build.ts"
import * as Roslyn from "./utils/Roslyn.ts"

type CSharpLowerer = Lowerer.Lowerer<Ast.Statement, Ast.Expression, Ast.Type>

const declining = Lowerer.declining(CSharp.lowerer)

// A free variable the test declares in C# as `type name = init;`.
interface Input {
  readonly variable: Abstract.Variable
  readonly type: string
  readonly init: string
}

const input = (name: string, type: Type.Type, csharpType: string, init: string): Input => ({
  variable: Abstract.variable(name, type),
  type: csharpType,
  init
})

const options = (inputs: ReadonlyArray<Input>) => ({
  bindings: Array.map(inputs, (item) => [item.variable, ref(item.variable.hint)] as const),
  reserved: Array.map(inputs, (item) => item.variable.hint)
})

const lower = (lowerer: CSharpLowerer, expr: Abstract.Expr, inputs: ReadonlyArray<Input>) =>
  Lowering.lower(lowerer, expr, options(inputs)).pipe(
    Effect.provideService(Capability.Capabilities, CSharp.capabilities)
  )

const printStatements = (statements: ReadonlyArray<Ast.Statement>): string =>
  CorePrinter.print(Doc.join(Array.map(statements, Printer.statement), Doc.hardline), { width: 100 })

const printExpression = (expression: Ast.Expression): string =>
  CorePrinter.print(Printer.expression(expression), { width: 100 })

// The statements, then the value.
const print = ({ statements, value }: Lowerer.Lowered<Ast.Statement, Ast.Expression>): string =>
  [printStatements(statements), printExpression(value)].join("\n").trim()

const xs = input("xs", Type.array(Type.float32, 4), "float[]", "[1.0f, -2.0f, 3.0f, 0.5f]")
const ns = input("ns", Type.list(Type.int32), "List<int>", "[3, 1, 4, 1, 5]")
const words = input("words", Type.list(Type.string), "List<string>", '["a", "bb"]')

const firstVariable = Abstract.variable("x", Type.float32)
const secondVariable = Abstract.variable("n", Type.int32)
const acc = Abstract.variable("acc", Type.float32)
const word = Abstract.variable("word", Type.string)
const total = Abstract.variable("total", Type.int32)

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
    expected: "float[] [2, -4, 6, 1]"
  },
  {
    name: "map over a list",
    expr: Abstract.map(ns.variable, Abstract.lambda([secondVariable], Abstract.add(secondVariable, Abstract.int(1)))),
    inputs: [ns],
    expected: "List`1 [4, 2, 5, 2, 6]"
  },
  {
    name: "filter",
    expr: Abstract.filter(words.variable, Abstract.lambda([word], Abstract.binary(word, "!=", Abstract.string("a")))),
    inputs: [words],
    expected: 'List`1 ["bb"]'
  },
  {
    name: "fold",
    expr: Abstract.fold(
      xs.variable,
      Abstract.float(0, Type.float32),
      Abstract.lambda([acc, firstVariable], Abstract.add(acc, firstVariable))
    ),
    inputs: [xs],
    expected: "Single 2.5"
  },
  {
    name: "a fold of a map, which hoists the map's loop",
    expr: Abstract.fold(
      Abstract.map(xs.variable, Abstract.lambda([firstVariable], Abstract.mul(firstVariable, firstVariable))),
      Abstract.float(0, Type.float32),
      Abstract.lambda([acc, firstVariable], Abstract.add(acc, firstVariable))
    ),
    inputs: [xs],
    expected: "Single 14.25"
  },
  {
    name: "operations nested in a lambda",
    expr: Abstract.map(
      ns.variable,
      Abstract.lambda(
        [secondVariable],
        Abstract.fold(
          Abstract.filter(words.variable, Abstract.lambda([word], Abstract.binary(word, "==", Abstract.string("bb")))),
          secondVariable,
          Abstract.lambda([total, word], Abstract.mul(total, Abstract.int(2)))
        )
      )
    ),
    inputs: [ns, words],
    expected: "List`1 [6, 2, 8, 2, 10]"
  }
]

const log = Abstract.variable("log", Type.fn([Type.int32], Type.bool))
const each = Abstract.iterate(ns.variable, Abstract.lambda([secondVariable], Abstract.call(log, [secondVariable])))

const iterate = (lowerer: CSharpLowerer) =>
  Lowering.lowerStatements(lowerer, [each], {
    bindings: [
      [ns.variable, ref("ns")],
      [log, ref("log")]
    ]
  }).pipe(Effect.provideService(Capability.Capabilities, CSharp.capabilities), Effect.map(printStatements))

describe("Lowering", () => {
  describe.each(cases)("$name", ({ expr, inputs }) => {
    it.effect("lowers idiomatically", ({ expect }) =>
      Effect.map(lower(CSharp.lowerer, expr, inputs), (lowered) => expect(print(lowered)).toMatchSnapshot())
    )

    it.effect("lowers through the loop fallback", ({ expect }) =>
      Effect.map(lower(declining, expr, inputs), (lowered) => expect(print(lowered)).toMatchSnapshot())
    )
  })

  it.effect("lowers iterate to foreach", ({ expect }) =>
    Effect.map(iterate(CSharp.lowerer), (statements) => expect(statements).toMatchSnapshot())
  )

  it.effect("lowers iterate through the loop fallback", ({ expect }) =>
    Effect.map(iterate(declining), (statements) => expect(statements).toMatchSnapshot())
  )
})

// Prints a value with its runtime type, so an array and a list differ.
const show = [
  "static string Show(object? value) => value switch",
  "{",
  '  string s => $"\\"{s}\\"",',
  '  System.Collections.IEnumerable e => "[" + string.Join(", ", e.Cast<object>().Select(Show)) + "]",',
  '  _ => System.Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture) ?? "null",',
  "};"
].join("\n")

// Every case, idiomatic and fallback, in one program: each in its own block,
// printing its value.
const program = Effect.fn("program")(function* () {
  const values = yield* Effect.forEach(
    Array.flatMap(cases, ({ expr, inputs }) =>
      Array.map([CSharp.lowerer, declining], (lowerer) => ({ lowerer, expr, inputs }))
    ),
    ({ lowerer, expr, inputs }) =>
      Effect.map(lower(lowerer, expr, inputs), (lowered) =>
        [
          "{",
          ...Array.map(inputs, (item) => `${item.type} ${item.variable.hint} = ${item.init};`),
          printStatements(lowered.statements),
          `var value = ${printExpression(lowered.value)};`,
          'Console.WriteLine(value.GetType().Name.Replace("Single[]", "float[]") + " " + Show(value));',
          "}"
        ].join("\n")
      ),
    { concurrency: 1 }
  )
  const effects = yield* Effect.forEach(
    [CSharp.lowerer, declining],
    (lowerer) =>
      Effect.map(iterate(lowerer), (loop) =>
        [
          "{",
          "List<int> ns = [7];",
          'Func<int, bool> log = v => { Console.WriteLine($"logged {v}"); return true; };',
          loop,
          "}"
        ].join("\n")
      ),
    { concurrency: 1 }
  )

  return ["using System;", "using System.Collections.Generic;", "using System.Linq;", ...values, ...effects, show].join(
    "\n"
  )
})

layer(NodeServices.layer)("Lowering under Roslyn", (roslyn) => {
  roslyn.effect("computes the same values both ways", (ctx) =>
    Effect.flatMap(program(), (source) =>
      Roslyn.expectOutput(
        ctx,
        source,
        [...Array.flatMap(cases, ({ expected }) => [expected, expected]), "logged 7", "logged 7", ""].join("\n")
      )
    )
  )
})
