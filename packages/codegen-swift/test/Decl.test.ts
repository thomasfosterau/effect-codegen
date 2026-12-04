import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as SourceFile from "@thomasfosterau/effect-codegen/SourceFile"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Printer from "@thomasfosterau/effect-codegen-swift/Printer"
import { id, inFunction, named, ref } from "./utils/build.ts"
import { expectOutput, expectParses } from "./utils/swiftc.ts"

const attr = (name: string) => new Ast.Attribute({ attributeName: named(name) })
const ident = (name: string) => new Ast.IdentifierPattern({ identifier: id(name) })
const binding = (name: string, fields: Omit<ConstructorParameters<typeof Ast.PatternBinding>[0], "pattern"> = {}) =>
  new Ast.PatternBinding({ pattern: ident(name), ...fields })
const param = (
  firstName: string,
  paramType: Ast.Type,
  fields: Omit<ConstructorParameters<typeof Ast.FunctionParameter>[0], "firstName" | "type"> = {}
) => new Ast.FunctionParameter({ firstName: firstName === "_" ? "_" : id(firstName), type: paramType, ...fields })
const selfMember = (name: string) => Ast.member(Ast.reference("self"), id(name))
const assign = (target: Ast.Expr, value: Ast.Expr) => Ast.stmt(Ast.infix(target, "=", value))
const comment = (text: string) => new Trivia.Trivia({ leading: [new Trivia.DocComment({ text })], trailing: [] })

const todoType = named("Todo")
const todosType = new Ast.ArrayType({ element: todoType })

const todo = new Ast.StructDecl({
  trivia: comment("A task on the list."),
  modifiers: ["public"],
  name: id("Todo"),
  inheritedTypes: [named("Identifiable"), named("Hashable"), named("Sendable")],
  members: [
    new Ast.VariableDecl({
      modifiers: ["public"],
      bindingSpecifier: "let",
      bindings: [binding("id", { typeAnnotation: named("UUID") })]
    }),
    new Ast.VariableDecl({
      modifiers: ["public"],
      bindingSpecifier: "var",
      bindings: [binding("title", { typeAnnotation: named("String") })]
    }),
    new Ast.VariableDecl({
      modifiers: ["public", "private(set)"],
      bindingSpecifier: "var",
      bindings: [binding("isDone", { typeAnnotation: named("Bool"), initializer: Ast.boolean(false) })]
    }),
    new Ast.VariableDecl({
      modifiers: ["public"],
      bindingSpecifier: "var",
      bindings: [
        binding("summary", {
          typeAnnotation: named("String"),
          accessors: {
            statements: [
              Ast.stmt(
                new Ast.TernaryExpr({
                  condition: ref("isDone"),
                  thenExpression: Ast.string(["done: ", ref("title")]),
                  elseExpression: ref("title")
                })
              )
            ]
          }
        })
      ]
    }),
    new Ast.InitializerDecl({
      modifiers: ["public"],
      parameters: [
        param("id", named("UUID"), { defaultValue: Ast.call(ref("UUID")) }),
        param("title", named("String"))
      ],
      body: [assign(selfMember("id"), ref("id")), assign(selfMember("title"), ref("title"))]
    }),
    new Ast.FunctionDecl({
      modifiers: ["public", "mutating"],
      name: id("toggle"),
      parameters: [],
      body: [Ast.stmt(Ast.call(Ast.member(ref("isDone"), id("toggle"))))]
    })
  ]
})

const filter = new Ast.EnumDecl({
  modifiers: ["public"],
  name: id("Filter"),
  inheritedTypes: [named("String"), named("CaseIterable")],
  members: [
    new Ast.EnumCaseDecl({
      elements: [
        new Ast.EnumCaseElement({ name: id("all") }),
        new Ast.EnumCaseElement({ name: id("active"), rawValue: Ast.string(["open"]) }),
        new Ast.EnumCaseElement({ name: id("done") })
      ]
    })
  ]
})

const tree = new Ast.EnumDecl({
  modifiers: ["indirect"],
  name: id("Tree"),
  genericParameterClause: new Ast.GenericParameterClause({
    parameters: [new Ast.GenericParameter({ name: id("Element") })]
  }),
  members: [
    new Ast.EnumCaseDecl({ elements: [new Ast.EnumCaseElement({ name: id("leaf") })] }),
    new Ast.EnumCaseDecl({
      elements: [
        new Ast.EnumCaseElement({
          name: id("node"),
          parameters: [
            new Ast.EnumCaseParameter({ type: named("Tree") }),
            new Ast.EnumCaseParameter({ firstName: id("value"), type: named("Element") }),
            new Ast.EnumCaseParameter({ type: named("Tree") })
          ]
        })
      ]
    })
  ]
})

const store = new Ast.ProtocolDecl({
  attributes: [attr("MainActor")],
  modifiers: ["public"],
  name: id("TodoStore"),
  primaryAssociatedTypes: [id("Item")],
  inheritedTypes: [named("AnyObject")],
  members: [
    new Ast.AssociatedTypeDecl({ name: id("Item"), inheritedTypes: [named("Identifiable")] }),
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [
        binding("items", {
          typeAnnotation: new Ast.ArrayType({ element: named("Item") }),
          accessors: [
            new Ast.AccessorDecl({ accessorSpecifier: "get" }),
            new Ast.AccessorDecl({ accessorSpecifier: "set" })
          ]
        })
      ]
    }),
    new Ast.FunctionDecl({
      name: id("load"),
      parameters: [],
      effectSpecifiers: new Ast.EffectSpecifiers({ async: true, throws: true }),
      returnType: new Ast.ArrayType({ element: named("Item") })
    }),
    new Ast.InitializerDecl({ optionalMark: "?", parameters: [param("path", named("String"))] })
  ]
})

// `@MainActor` goes on the protocol rather than the class, because top-level
// code in a compiled `main.swift` isn't main-actor isolated.
const model = new Ast.ClassDecl({
  modifiers: ["final"],
  name: id("Model"),
  members: [
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [binding("todos", { typeAnnotation: todosType, initializer: new Ast.ArrayExpr({ elements: [] }) })]
    }),
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [
        binding("count", { initializer: Ast.integer(0n) }),
        binding("limit", { initializer: Ast.integer(10n) })
      ]
    }),
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [
        binding("filter", {
          initializer: Ast.member(ref("Filter"), id("all")),
          accessors: [
            new Ast.AccessorDecl({
              accessorSpecifier: "didSet",
              body: [Ast.stmt(Ast.call(ref("print"), [ref("filter")]))]
            })
          ]
        })
      ]
    }),
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [
        binding("first", {
          typeAnnotation: new Ast.OptionalType({ wrappedType: todoType }),
          accessors: [
            new Ast.AccessorDecl({
              accessorSpecifier: "get",
              body: [new Ast.ReturnStmt({ expression: Ast.member(ref("todos"), id("first")) })]
            }),
            new Ast.AccessorDecl({
              accessorSpecifier: "set",
              parameter: id("todo"),
              body: [
                new Ast.GuardStmt({
                  conditions: [new Ast.OptionalBindingCondition({ bindingSpecifier: "let", pattern: ident("todo") })],
                  body: [new Ast.ReturnStmt({})]
                }),
                Ast.stmt(Ast.call(Ast.member(ref("todos"), id("insert")), [todoRef(), [id("at"), Ast.integer(0n)]]))
              ]
            })
          ]
        })
      ]
    }),
    new Ast.FunctionDecl({
      attributes: [attr("discardableResult")],
      name: id("add"),
      parameters: [
        param("_", named("String"), { secondName: id("title") }),
        param("at", new Ast.AttributedType({ specifiers: ["inout"], baseType: named("Int") }), {
          secondName: id("index")
        })
      ],
      returnType: todoType,
      body: [
        new Ast.VariableDecl({
          bindingSpecifier: "let",
          bindings: [binding("todo", { initializer: Ast.call(ref("Todo"), [[id("title"), ref("title")]]) })]
        }),
        Ast.stmt(Ast.call(Ast.member(ref("todos"), id("insert")), [todoRef(), [id("at"), ref("index")]])),
        Ast.stmt(Ast.infix(ref("index"), "+=", Ast.integer(1n))),
        new Ast.ReturnStmt({ expression: todoRef() })
      ]
    })
  ]
})

function todoRef(): Ast.Expr {
  return ref("todo")
}

const describable = new Ast.ExtensionDecl({
  extendedType: todoType,
  inheritedTypes: [named("CustomStringConvertible")],
  members: [
    new Ast.VariableDecl({
      modifiers: ["public"],
      bindingSpecifier: "var",
      bindings: [
        binding("description", { typeAnnotation: named("String"), accessors: { statements: [Ast.stmt(ref("title"))] } })
      ]
    })
  ]
})

const filtered = new Ast.ExtensionDecl({
  extendedType: named("Array"),
  genericWhereClause: new Ast.GenericWhereClause({
    requirements: [new Ast.SameTypeRequirement({ leftType: named("Element"), rightType: todoType })]
  }),
  members: [
    new Ast.FunctionDecl({
      name: id("matching"),
      genericParameterClause: new Ast.GenericParameterClause({
        parameters: [new Ast.GenericParameter({ name: id("S"), inheritedType: named("StringProtocol") })]
      }),
      parameters: [param("_", named("S"), { secondName: id("text") })],
      returnType: new Ast.ArrayType({ element: todoType }),
      body: [
        new Ast.ReturnStmt({
          expression: Ast.call(
            Ast.member(Ast.reference("self"), id("filter")),
            [],
            Ast.closure([
              Ast.stmt(
                Ast.call(Ast.member(Ast.member(Ast.reference("$0"), id("title")), id("contains")), [ref("text")])
              )
            ])
          )
        })
      ]
    })
  ]
})

const file = new Ast.SourceFile({
  items: [
    new Ast.ImportDecl({ path: [id("Foundation")] }),
    new Ast.ImportDecl({ importKind: "struct", path: [id("Foundation"), id("UUID")] }),
    new Ast.TypeAliasDecl({ name: id("Todos"), type: todosType }),
    todo,
    filter,
    tree,
    store,
    model,
    describable,
    filtered,
    new Ast.VariableDecl({
      bindingSpecifier: "var",
      bindings: [binding("index", { initializer: Ast.integer(0n) })]
    }),
    new Ast.VariableDecl({
      bindingSpecifier: "let",
      bindings: [binding("model", { initializer: Ast.call(ref("Model")) })]
    }),
    Ast.stmt(
      Ast.call(Ast.member(ref("model"), id("add")), [
        Ast.string(["Write tests"]),
        [id("at"), new Ast.InOutExpr({ expression: ref("index") })]
      ])
    ),
    Ast.stmt(
      Ast.call(ref("print"), [
        Ast.member(Ast.member(ref("model"), id("todos")), id("count")),
        ref("index"),
        Ast.member(
          Ast.call(Ast.member(Ast.member(ref("model"), id("todos")), id("matching")), [Ast.string(["tests"])]),
          id("count")
        ),
        Ast.member(Ast.member(ref("Filter"), id("active")), id("rawValue"))
      ])
    )
  ]
})

const printed = SourceFile.print(SourceFile.make({ path: "main.swift", content: Printer.sourceFile(file) }))

describe("Swift declarations", () => {
  it("prints a whole file", ({ expect }) => {
    expect(printed).toMatchSnapshot()
  })

  it("prints local declarations in a code block", ({ expect }) => {
    expect(
      inFunction("local", [
        new Ast.VariableDecl({ bindingSpecifier: "let", bindings: [binding("x", { initializer: Ast.integer(1n) })] }),
        new Ast.FunctionDecl({ name: id("helper"), parameters: [], body: [] }),
        new Ast.TypeAliasDecl({ name: id("Pair"), type: named("Int") }),
        new Ast.StructDecl({ name: id("Box"), members: [] }),
        Ast.stmt(Ast.call(ref("helper")))
      ])
    ).toMatchSnapshot()
  })

  it("breaks long parameter lists one per line", ({ expect }) => {
    const long = new Ast.FunctionDecl({
      modifiers: ["public", "static"],
      name: id("configure"),
      parameters: [
        param("configuration", named("Configuration")),
        param("environment", named("Environment"), { defaultValue: Ast.member(ref("Environment"), id("production")) }),
        param("_", new Ast.AttributedType({ attributes: [attr("escaping")], baseType: named("Handler") }), {
          secondName: id("handler")
        }),
        param("value", named("Int"), { attributes: [attr("Clamped")] })
      ],
      effectSpecifiers: new Ast.EffectSpecifiers({ throws: true }),
      returnType: named("Session"),
      body: []
    })
    expect(CorePrinter.print(Printer.decl(long), { width: 80 })).toMatchSnapshot()
  })
})

layer(NodeServices.layer)("Swift declarations under swiftc", (swiftc) => {
  swiftc.effect("parses the whole file", () => expectParses(printed))
  swiftc.effect("compiles and runs the whole file", () => expectOutput(printed, "1 1 1 open\n"))
})
