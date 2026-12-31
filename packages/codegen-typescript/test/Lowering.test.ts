// Lowers each abstract operation to TypeScript, idiomatically and through the
// loop fallback, type-checks both, then runs them to check they compute the
// same values.
import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as Capability from "@thomasfosterau/effect-codegen/Capability"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Abstract from "@thomasfosterau/effect-codegen-abstract/Ast"
import * as Lowerer from "@thomasfosterau/effect-codegen-abstract/Lowerer"
import * as Lowering from "@thomasfosterau/effect-codegen-abstract/Lowering"
import * as Type from "@thomasfosterau/effect-codegen-abstract/Type"
import type * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as TypeScript from "@thomasfosterau/effect-codegen-typescript/Lowering"
import * as Printer from "@thomasfosterau/effect-codegen-typescript/Printer"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import ts from "typescript"
import { ident } from "./utils/Build.ts"
import { run } from "./utils/Node.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

type TypeScriptLowerer = Lowerer.Lowerer<Ast.Statement, Ast.Expression, Ast.Type>

const declining = Lowerer.declining(TypeScript.lowerer)

// A free variable the test declares as `const name: type = init`.
interface Input {
  readonly variable: Abstract.Variable
  readonly type: string
  readonly init: string
}

const input = (name: string, type: Type.Type, typeScriptType: string, init: string): Input => ({
  variable: Abstract.variable(name, type),
  type: typeScriptType,
  init
})

const options = (inputs: ReadonlyArray<Input>) => ({
  bindings: Array.map(inputs, (item) => [item.variable, ident(item.variable.hint)] as const),
  reserved: Array.map(inputs, (item) => item.variable.hint)
})

const lower = (lowerer: TypeScriptLowerer, expr: Abstract.Expr, inputs: ReadonlyArray<Input>) =>
  Lowering.lower(lowerer, expr, options(inputs)).pipe(
    Effect.provideService(Capability.Capabilities, TypeScript.capabilities)
  )

const printStatements = (statements: ReadonlyArray<Ast.Statement>): string =>
  CorePrinter.print(Doc.join(Array.map(statements, Printer.statement), Doc.hardline), { width: 100 })

const printExpression = (expression: Ast.Expression): string =>
  CorePrinter.print(Printer.expression(expression), { width: 100 })

// The statements, then the value.
const print = ({ statements, value }: Lowerer.Lowered<Ast.Statement, Ast.Expression>): string =>
  [printStatements(statements), printExpression(value)].join("\n").trim()

const xs = input("xs", Type.array(Type.float32, 4), "number[]", "[1, -2, 3, 0.5]")
const ns = input("ns", Type.list(Type.int32), "number[]", "[3, 1, 4, 1, 5]")
const bigs = input("bigs", Type.list(Type.int64), "bigint[]", "[3n, 1n, 4n]")
const words = input("words", Type.list(Type.string), "string[]", '["a", "bb"]')

const firstVariable = Abstract.variable("x", Type.float32)
const secondVariable = Abstract.variable("n", Type.int32)
const big = Abstract.variable("big", Type.int64)
const acc = Abstract.variable("acc", Type.float32)
const total = Abstract.variable("total", Type.int64)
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
    expected: "2,-4,6,1"
  },
  {
    name: "map over a list with integer division",
    expr: Abstract.map(
      ns.variable,
      Abstract.lambda([secondVariable], Abstract.binary(secondVariable, "/", Abstract.int(2)))
    ),
    inputs: [ns],
    expected: "1,0,2,0,2"
  },
  {
    name: "filter",
    expr: Abstract.filter(words.variable, Abstract.lambda([word], Abstract.binary(word, "!=", Abstract.string("a")))),
    inputs: [words],
    expected: "bb"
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
    name: "fold of 64-bit integers",
    expr: Abstract.fold(
      bigs.variable,
      Abstract.int(0, Type.int64),
      Abstract.lambda([total, big], Abstract.add(total, big))
    ),
    inputs: [bigs],
    expected: "8"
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

const iterate = (lowerer: TypeScriptLowerer) =>
  Lowering.lowerStatements(lowerer, [each], {
    bindings: [
      [ns.variable, ident("ns")],
      [log, ident("log")]
    ]
  }).pipe(Effect.provideService(Capability.Capabilities, TypeScript.capabilities), Effect.map(printStatements))

describe("Lowering", () => {
  describe.each(cases)("$name", ({ expr, inputs }) => {
    it.effect("lowers idiomatically", ({ expect }) =>
      Effect.map(lower(TypeScript.lowerer, expr, inputs), (lowered) => expect(print(lowered)).toMatchSnapshot())
    )

    it.effect("lowers through the loop fallback", ({ expect }) =>
      Effect.map(lower(declining, expr, inputs), (lowered) => expect(print(lowered)).toMatchSnapshot())
    )
  })

  it.effect("lowers iterate to for…of", ({ expect }) =>
    Effect.map(iterate(TypeScript.lowerer), (statements) => expect(statements).toMatchSnapshot())
  )

  it.effect("lowers iterate through the loop fallback", ({ expect }) =>
    Effect.map(iterate(declining), (statements) => expect(statements).toMatchSnapshot())
  )
})

const lowerers: ReadonlyArray<TypeScriptLowerer> = [TypeScript.lowerer, declining]

// Every case, idiomatic and fallback, as a function returning its value as a
// string, then the iterate cases, which log what they visit.
const program = Effect.fn("program")(function* () {
  const values = yield* Effect.forEach(
    Array.flatMap(cases, ({ expr, inputs }) => Array.map(lowerers, (lowerer) => ({ lowerer, expr, inputs }))),
    ({ lowerer, expr, inputs }) =>
      Effect.map(lower(lowerer, expr, inputs), (lowered) =>
        [
          "(() => {",
          ...Array.map(inputs, (item) => `const ${item.variable.hint}: ${item.type} = ${item.init};`),
          printStatements(lowered.statements),
          `return String(${printExpression(lowered.value)});`,
          "})()"
        ].join("\n")
      ),
    { concurrency: 1 }
  )
  const effects = yield* Effect.forEach(
    lowerers,
    (lowerer) =>
      Effect.map(iterate(lowerer), (loop) =>
        [
          "(() => {",
          "const ns: number[] = [7, 8];",
          "const logged: number[] = [];",
          "const log = (n: number): boolean => logged.push(n) > 0;",
          loop,
          "return String(logged);",
          "})()"
        ].join("\n")
      ),
    { concurrency: 1 }
  )

  return `const results: string[] = [\n${[...values, ...effects].join(",\n")}\n];\nresults;\n`
})

layer(NodeServices.layer, { concurrent: false })("Lowering in TypeScript", (node) => {
  node.effect(
    "type-checks and computes the same values both ways",
    ({ expect }) =>
      Effect.gen(function* () {
        const source = yield* program()
        expect(TypeScriptSyntax.checkErrors({ "lowered.ts": source })).toEqual([])
        const javaScript = ts.transpileModule(source, {
          compilerOptions: { target: ts.ScriptTarget.ESNext }
        }).outputText
        const output = yield* run(`${javaScript}\nconsole.log(results.join("\\n"));\n`)
        expect(output).toBe(
          [...Array.flatMap(cases, ({ expected }) => [expected, expected]), "7,8", "7,8", ""].join("\n")
        )
      }),
    TypeScriptSyntax.checkTimeout
  )
})
