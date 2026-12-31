import { assert, describe, it } from "@effect/vitest"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as EffectCodegen from "@thomasfosterau/effect-codegen-typescript/EffectCodegen"
import * as Codegen from "effect/Codegen"
import * as Schema from "effect/Schema"
import * as SchemaRepresentation from "effect/SchemaRepresentation"
import { block, call, declare, dot, expr, id, objectLiteral, property, ref } from "./utils/Build.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const SchemaModule = Codegen.importNamespace("effect/Schema", "Schema")

// `export const name = initializer`.
const exported = (name: CoreIdentifier.Identifier, initializer: Ast.Expression): Ast.VariableStatement =>
  new Ast.VariableStatement({
    modifiers: ["export"],
    declarationList: new Ast.VariableDeclarationList({
      kind: "const",
      declarations: [new Ast.VariableDeclaration({ name, initializer })]
    })
  })

const reference = (name: CoreIdentifier.Identifier): Ast.IdentifierReference => new Ast.IdentifierReference({ name })

// `export const <binding> = Schema.Struct({ name: Schema.String })`, with
// the `Schema` import resolved by the module.
const struct = (binding: Codegen.Binding): Codegen.Fragment =>
  EffectCodegen.statement((resolve) =>
    exported(
      resolve(binding),
      call(
        dot(reference(resolve(SchemaModule)), "Struct"),
        objectLiteral(property("name", dot(reference(resolve(SchemaModule)), "String")))
      )
    )
  )

const parses = (source: string): void => assert.deepStrictEqual(TypeScriptSyntax.errors({ "module.ts": source }), [])

describe("fragments", () => {
  it("prints a declaration whose imports the module resolves", ({ expect }) => {
    const module = new Codegen.Module()
    const person = module.declare("Person")
    const source = module.define(person, [struct(person)]).print()
    expect(source).toMatchInlineSnapshot(`
      "import * as Schema from "effect/Schema"

      export const Person = Schema.Struct({ name: Schema.String });
      "
    `)
    parses(source)
  })

  it("follows the names the module gives clashing bindings", ({ expect }) => {
    const module = new Codegen.Module(["Person"])
    // A local `Schema` makes the module alias the import.
    const local = module.declare("Schema")
    const person = module.declare("Person")
    const source = module
      .define(local, [Codegen.code`const ${local} = 1`])
      .define(person, [struct(person)])
      .print()
    expect(source).toMatchInlineSnapshot(`
      "import * as Schema1 from "effect/Schema"

      const Schema = 1

      export const Person1 = Schema1.Struct({ name: Schema1.String });
      "
    `)
    parses(source)
  })

  it("lays expressions and types out at the width given", ({ expect }) => {
    const module = new Codegen.Module()
    const value = module.declare("value")
    const long = call("combine", ...Array.from({ length: 6 }, (_, index) => reference(id(`argument${index}`))))
    const source = module
      .define(value, [
        Codegen.code`export const ${value}: ${EffectCodegen.type(ref("Array", ref("number")))} = ${EffectCodegen.expression(long, { width: 40 })}`
      ])
      .print()
    expect(source).toMatchInlineSnapshot(`
      "export const value: Array<number> = combine(
        argument0,
        argument1,
        argument2,
        argument3,
        argument4,
        argument5,
      )
      "
    `)
    parses(source)
  })

  it("indents a fragment placed in a block", ({ expect }) => {
    const module = new Codegen.Module()
    const run = module.declare("run")
    const body = EffectCodegen.statements([expr(call("first")), declare("x", call("second"))])
    const source = module.define(run, [Codegen.code`function ${run}() {\n  ${Codegen.indent(body)}\n}`]).print()
    expect(source).toMatchInlineSnapshot(`
      "function run() {
        first();

        const x = second();
      }
      "
    `)
    parses(source)
  })

  it("prints a block statement", () => {
    const module = new Codegen.Module()
    module.add(EffectCodegen.statement(block(expr(call("go")))))
    assert.strictEqual(module.print(), "{\n  go();\n}\n")
  })

  it("throws when a binding belongs to another module", () => {
    const other = new Codegen.Module().declare("elsewhere")
    const module = new Codegen.Module()
    module.add(EffectCodegen.expression((resolve) => reference(resolve(other))))
    assert.throws(() => module.print(), /another module/)
  })

  it("throws when a provided import's name can't be bound", () => {
    const module = new Codegen.Module()
    const binding = module.provideImport({
      module: "lib",
      kind: "Named",
      imported: "x",
      local: "x-y",
      typeOnly: false,
      attributes: ""
    })
    module.add(EffectCodegen.expression((resolve) => reference(resolve(binding))))
    assert.throws(() => module.print(), /x-y/)
  })
})

describe("modules", () => {
  it("sits beside schemas the module generates", ({ expect }) => {
    const module = new Codegen.Module()
    const document = SchemaRepresentation.toRepresentation(Schema.Struct({ id: Schema.String }).ast)
    const user = module.addSchemas({ User: document.representation }, { references: document.references }).get("User")
    assert.isDefined(user)
    const users = module.declare("users")
    const source = module
      .define(
        users,
        [
          EffectCodegen.statement((resolve) =>
            exported(resolve(users), call(dot(reference(resolve(SchemaModule)), "Array"), reference(resolve(user))))
          )
        ],
        [user]
      )
      .print()
    expect(source).toMatchSnapshot()
    parses(source)
  })

  it("emits a module as a source file, exactly as it prints", () => {
    const module = new Codegen.Module()
    const greeting = module.declare("greeting")
    module.define(greeting, [Codegen.code`export const ${greeting} = \`two\n  lines   \``])
    const file = EffectCodegen.toSourceFile(module, { path: "greeting.ts" })
    assert.strictEqual(file.path, "greeting.ts")
    assert.strictEqual(SourceFile.print(file), module.print())
  })

  it("prints a header above the module", () => {
    const module = new Codegen.Module().add(Codegen.code`export {}`)
    const file = EffectCodegen.toSourceFile(module, { path: "empty.ts", header: Doc.text("// Generated.") })
    assert.strictEqual(SourceFile.print(file), "// Generated.\n\nexport {}\n")
  })
})
