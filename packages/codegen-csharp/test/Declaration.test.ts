import { describe, it, layer } from "@effect/vitest"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-csharp/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-csharp/Literal"
import * as CSharpPrinter from "@thomasfosterau/effect-codegen-csharp/Printer"
import * as Array from "effect/Array"
import {
  args,
  array,
  assign,
  binary,
  block,
  call,
  exprStatement,
  id,
  int,
  local,
  member,
  named,
  nullable,
  parameter,
  predefined,
  ref,
  returns,
  string,
  writeLine
} from "./utils/Build.ts"
import * as Roslyn from "./utils/Roslyn.ts"

const double = predefined("double")
const bool = predefined("bool")
const num = (value: number): Ast.Expression => Literal.integer(BigInt(value))

const print = (node: Ast.CompilationUnit): string => Printer.print(CSharpPrinter.compilationUnit(node))

const attribute = (dotted: string, ...values: ReadonlyArray<Ast.Expression>): Ast.AttributeList =>
  new Ast.AttributeList({
    attributes: [
      Array.isReadonlyArrayNonEmpty(values)
        ? new Ast.Attribute({
            name: named(dotted),
            arguments: Array.map(values, (expression) => new Ast.AttributeArgument({ expression }))
          })
        : new Ast.Attribute({ name: named(dotted) })
    ]
  })

const get = new Ast.Accessor({ kind: "get" })

const docComment = (text: string) => new Trivia.Trivia({ leading: [new Trivia.DocComment({ text })], trailing: [] })

const property = (
  type: Ast.Type,
  name: string,
  options: Partial<Pick<Ast.PropertyDeclaration, "modifiers" | "accessors" | "expressionBody" | "initializer">>
): Ast.PropertyDeclaration => new Ast.PropertyDeclaration({ type, identifier: id(name), ...options })

const method = (
  returnType: Ast.Type,
  name: string,
  parameters: ReadonlyArray<Ast.Parameter>,
  options: Partial<Pick<Ast.MethodDeclaration, "modifiers" | "body">>
): Ast.MethodDeclaration => new Ast.MethodDeclaration({ returnType, identifier: id(name), parameters, ...options })

const field = (modifiers: ReadonlyArray<Ast.Modifier>, type: Ast.Type, name: string, initializer?: Ast.Expression) =>
  new Ast.FieldDeclaration({
    modifiers,
    declaration: new Ast.VariableDeclaration({
      type,
      variables: [
        initializer === undefined
          ? new Ast.VariableDeclarator({ identifier: id(name) })
          : new Ast.VariableDeclarator({ identifier: id(name), initializer })
      ]
    })
  })

const areaInterface = new Ast.TypeDeclaration({
  modifiers: ["public"],
  kind: "interface",
  identifier: id("IShape"),
  members: [
    property(double, "Area", { accessors: [get] }),
    method(string, "Describe", [], { body: binary(Literal.string("area "), "+", ref("Area")) })
  ],
  trivia: docComment("<summary>A shape with an area.</summary>")
})

const kindEnum = new Ast.EnumDeclaration({
  modifiers: ["public"],
  identifier: id("Kind"),
  baseType: predefined("byte"),
  members: [
    new Ast.EnumMember({ identifier: id("Circle"), value: num(1) }),
    new Ast.EnumMember({ identifier: id("Square") }),
    new Ast.EnumMember({
      attributes: [attribute("Obsolete", Literal.string("Use Square"))],
      identifier: id("Box"),
      value: ref("Square")
    })
  ]
})

const factory = new Ast.DelegateDeclaration({
  modifiers: ["public"],
  returnType: named("T"),
  identifier: id("Factory"),
  typeParameters: [new Ast.TypeParameter({ variance: "out", identifier: id("T") })],
  parameters: [parameter("size", double)],
  constraints: [
    new Ast.TypeParameterConstraintClause({
      name: id("T"),
      constraints: [new Ast.TypeConstraint({ type: named("IShape") })]
    })
  ]
})

const circle = new Ast.TypeDeclaration({
  modifiers: ["sealed", "public"],
  kind: "record",
  identifier: id("Circle"),
  parameters: [parameter("Radius", double)],
  baseList: [new Ast.BaseType({ type: named("IShape") })],
  members: [
    property(double, "Area", {
      modifiers: ["public"],
      expressionBody: binary(binary(ref("PI"), "*", ref("Radius")), "*", ref("Radius"))
    })
  ]
})

const square = new Ast.TypeDeclaration({
  modifiers: ["readonly", "public"],
  kind: "record struct",
  identifier: id("Square"),
  parameters: [parameter("Side", double)],
  baseList: [new Ast.BaseType({ type: named("IShape") })],
  members: [
    property(double, "Area", { modifiers: ["public"], expressionBody: binary(ref("Side"), "*", ref("Side")) }),
    new Ast.OperatorDeclaration({
      modifiers: ["static", "public"],
      returnType: named("Square"),
      operator: "*",
      isChecked: false,
      parameters: [parameter("square", named("Square")), parameter("factor", double)],
      body: new Ast.ImplicitObjectCreation({
        arguments: args([binary(member(ref("square"), "Side"), "*", ref("factor"))])
      })
    }),
    new Ast.ConversionOperatorDeclaration({
      modifiers: ["public", "static"],
      kind: "explicit",
      isChecked: false,
      type: double,
      parameters: [parameter("square", named("Square"))],
      body: member(ref("square"), "Side")
    })
  ]
})

const changed = member(ref("Changed"), "Invoke", "?.")

const figure = new Ast.TypeDeclaration({
  modifiers: ["abstract", "public"],
  kind: "class",
  identifier: id("Shape"),
  parameters: [parameter("name", string)],
  baseList: [new Ast.BaseType({ type: named("IShape") })],
  members: [
    field(["static", "private"], int, "s_count"),
    field(["const", "public"], int, "MaxSides", num(12)),
    new Ast.EventFieldDeclaration({
      modifiers: ["public"],
      declaration: new Ast.VariableDeclaration({
        type: nullable(named("EventHandler")),
        variables: [new Ast.VariableDeclarator({ identifier: id("Changed") })]
      })
    }),
    field(["readonly", "private"], named("List", string), "_tags", new Ast.CollectionExpression({})),
    new Ast.ConstructorDeclaration({
      modifiers: ["static"],
      identifier: id("Shape"),
      body: block(exprStatement(assign(ref("s_count"), num(0))))
    }),
    new Ast.ConstructorDeclaration({
      modifiers: ["protected"],
      identifier: id("Shape"),
      initializer: new Ast.ConstructorInitializer({ kind: "this", arguments: args([Literal.string("shape")]) }),
      body: block()
    }),
    new Ast.DestructorDeclaration({ identifier: id("Shape"), body: block() }),
    property(string, "Name", {
      modifiers: ["public"],
      accessors: [get, new Ast.Accessor({ kind: "init" })],
      initializer: ref("name")
    }),
    property(int, "Sides", {
      modifiers: ["required", "public"],
      accessors: [get, new Ast.Accessor({ kind: "set" })]
    }),
    property(double, "Area", { modifiers: ["abstract", "public"], accessors: [get] }),
    new Ast.IndexerDeclaration({
      modifiers: ["public"],
      type: string,
      parameters: [parameter("index", int)],
      accessors: [
        new Ast.Accessor({
          kind: "get",
          body: new Ast.ElementAccess({
            expression: ref("_tags"),
            isConditional: false,
            arguments: [new Ast.Argument({ refKind: "none", expression: ref("index") })]
          })
        }),
        new Ast.Accessor({
          kind: "set",
          body: block(
            exprStatement(
              assign(
                new Ast.ElementAccess({
                  expression: ref("_tags"),
                  isConditional: false,
                  arguments: [new Ast.Argument({ refKind: "none", expression: ref("index") })]
                }),
                ref("value")
              )
            ),
            exprStatement(call(changed, new Ast.ThisExpression({}), member(named("EventArgs"), "Empty")))
          )
        })
      ]
    }),
    new Ast.EventDeclaration({
      modifiers: ["public"],
      type: named("EventHandler"),
      identifier: id("Renamed"),
      accessors: [
        new Ast.Accessor({ kind: "add", body: block(exprStatement(assign(ref("Changed"), ref("value"), "+="))) }),
        new Ast.Accessor({ kind: "remove", body: block(exprStatement(assign(ref("Changed"), ref("value"), "-="))) })
      ]
    }),
    new Ast.MethodDeclaration({
      modifiers: ["virtual", "public"],
      returnType: named("T"),
      identifier: id("Accept"),
      typeParameters: [new Ast.TypeParameter({ variance: "none", identifier: id("T") })],
      parameters: [parameter("visitor", named("Func", named("Shape"), named("T")))],
      constraints: [
        new Ast.TypeParameterConstraintClause({
          name: id("T"),
          constraints: [new Ast.KeywordConstraint({ keyword: "notnull" })]
        })
      ],
      body: call("visitor", new Ast.ThisExpression({}))
    }),
    new Ast.PropertyDeclaration({
      type: double,
      explicitInterface: named("IShape"),
      identifier: id("Area"),
      expressionBody: ref("Area")
    })
  ]
})

const extensions = new Ast.TypeDeclaration({
  modifiers: ["static", "public"],
  kind: "class",
  identifier: id("ShapeExtensions"),
  members: [
    new Ast.ExtensionBlockDeclaration({
      receiverType: named("IShape"),
      receiver: id("shape"),
      members: [
        property(bool, "IsLarge", {
          modifiers: ["public"],
          expressionBody: binary(member(ref("shape"), "Area"), ">", num(100))
        })
      ]
    }),
    new Ast.MethodDeclaration({
      modifiers: ["static", "public"],
      returnType: double,
      identifier: id("Total"),
      parameters: [
        new Ast.Parameter({
          modifiers: ["this"],
          type: named("IEnumerable", named("IShape")),
          identifier: id("shapes")
        })
      ],
      body: block(
        local("total", Literal.real(0)),
        new Ast.ForEach({
          isAwait: false,
          type: "var",
          designation: id("s"),
          expression: ref("shapes"),
          statement: exprStatement(assign(ref("total"), member(ref("s"), "Area"), "+="))
        }),
        returns(ref("total"))
      )
    })
  ]
})

const using = (dotted: string, options?: { readonly isGlobal?: boolean; readonly isStatic?: boolean }) =>
  new Ast.UsingDirective({
    isGlobal: options?.isGlobal ?? false,
    isStatic: options?.isStatic ?? false,
    target: named(dotted)
  })

const usings = [
  using("System.Collections.Generic"),
  using("System.Math", { isStatic: true }),
  using("System", { isGlobal: true }),
  new Ast.UsingDirective({
    isGlobal: false,
    isStatic: false,
    alias: id("Pair"),
    target: new Ast.TupleType({
      elements: [
        new Ast.TupleElement({ type: int, identifier: id("Left") }),
        new Ast.TupleElement({ type: int, identifier: id("Right") })
      ]
    })
  })
]

const declarations: ReadonlyArray<Ast.Member> = [areaInterface, kindEnum, factory, circle, square, figure, extensions]

// A small but realistic file using every kind of declaration.
const library = new Ast.CompilationUnit({
  nullable: "enable",
  usings,
  attributes: [
    new Ast.AttributeList({
      target: "assembly",
      attributes: [
        new Ast.Attribute({
          name: named("System.Reflection.AssemblyDescription"),
          arguments: [new Ast.AttributeArgument({ expression: Literal.string("Generated shapes") })]
        })
      ]
    })
  ],
  namespace: named("Shapes"),
  members: declarations,
  trivia: new Trivia.Trivia({ leading: [new Trivia.LineComment({ text: "<auto-generated />" })], trailing: [] })
})

// The same declarations, used from top-level statements.
const program = new Ast.CompilationUnit({
  usings,
  statements: [
    local("square", binary(new Ast.ObjectCreation({ type: named("Square"), arguments: args([num(2)]) }), "*", num(3))),
    writeLine(member(ref("square"), "Area")),
    writeLine(new Ast.Cast({ type: double, expression: ref("square") })),
    writeLine(
      new Ast.With({
        expression: new Ast.ObjectCreation({ type: named("Circle"), arguments: args([num(1)]) }),
        initializer: new Ast.Initializer({ kind: "object", expressions: [assign(ref("Radius"), num(2))] })
      })
    ),
    new Ast.LocalDeclaration({
      kind: "plain",
      declaration: new Ast.VariableDeclaration({
        type: named("IShape"),
        variables: [new Ast.VariableDeclarator({ identifier: id("described"), initializer: ref("square") })]
      })
    }),
    writeLine(call(member(ref("described"), "Describe"))),
    writeLine(member(ref("described"), "IsLarge")),
    writeLine(
      call(
        member(
          new Ast.ArrayCreation({
            type: array(named("IShape"), 1),
            initializer: new Ast.Initializer({
              kind: "array",
              expressions: [
                ref("described"),
                new Ast.ObjectCreation({ type: named("Circle"), arguments: args([num(1)]) })
              ]
            })
          }),
          "Total"
        )
      )
    )
  ],
  members: declarations
})

const parsesOnly = new Ast.CompilationUnit({
  externs: [new Ast.ExternAlias({ identifier: id("Legacy") })],
  members: [
    new Ast.NamespaceDeclaration({
      name: named("Outer"),
      usings: [using("System.Text")],
      members: [
        new Ast.NamespaceDeclaration({ name: named("Inner.Most") }),
        new Ast.TypeDeclaration({
          kind: "interface",
          identifier: id("IVisitor"),
          typeParameters: [
            new Ast.TypeParameter({ attributes: [attribute("Marker")], variance: "in", identifier: id("T") })
          ],
          members: [
            method(predefined("void"), "Visit", [parameter("value", named("T"))], {}),
            new Ast.OperatorDeclaration({
              modifiers: ["static", "abstract"],
              returnType: named("T"),
              operator: "+",
              isChecked: true,
              parameters: [parameter("left", named("T")), parameter("right", named("T"))]
            })
          ]
        }),
        new Ast.TypeDeclaration({ kind: "class", identifier: id("Empty") }),
        new Ast.TypeDeclaration({ kind: "struct", identifier: id("Unit"), members: [] }),
        new Ast.TypeDeclaration({
          modifiers: ["partial", "ref", "readonly", "public"],
          kind: "struct",
          identifier: id("Span2"),
          members: [
            new Ast.MethodDeclaration({
              attributes: [
                new Ast.AttributeList({
                  target: "return",
                  attributes: [
                    new Ast.Attribute({ name: named("NotNull") }),
                    new Ast.Attribute({
                      name: named("Description"),
                      arguments: [
                        new Ast.AttributeArgument({ expression: Literal.string("x") }),
                        new Ast.AttributeArgument({ parameter: id("category"), expression: Literal.string("y") }),
                        new Ast.AttributeArgument({ property: id("Order"), expression: num(1) })
                      ]
                    })
                  ]
                })
              ],
              modifiers: ["partial", "static", "extern", "private"],
              returnType: string,
              identifier: id("Native"),
              parameters: [
                new Ast.Parameter({
                  attributes: [attribute("In")],
                  modifiers: ["ref", "readonly", "scoped"],
                  type: int,
                  identifier: id("value")
                })
              ]
            })
          ]
        })
      ],
      trivia: new Trivia.Trivia({
        leading: [new Trivia.LineComment({ text: "A namespace with a body." })],
        trailing: []
      })
    })
  ]
})

describe("Printer.compilationUnit", () => {
  it("prints a file using every kind of declaration", ({ expect }) => {
    expect(print(library)).toMatchSnapshot()
  })

  it("prints block namespaces, extern aliases, and members without bodies", ({ expect }) => {
    expect(print(parsesOnly)).toMatchSnapshot()
  })

  it("writes modifiers in the conventional order", ({ expect }) => {
    const all = Array.reverse(Ast.Modifier.literals)
    expect(Printer.print(CSharpPrinter.member(field(all, int, "x")))).toBe(`${Ast.Modifier.literals.join(" ")} int x;`)
  })

  it("refuses declarations C# would reject", ({ expect }) => {
    expect(() => new Ast.TypeDeclaration({ kind: "interface", identifier: id("I"), parameters: [] })).toThrow(
      "Schema validation failed"
    )
    expect(
      () =>
        new Ast.TypeDeclaration({
          kind: "class",
          identifier: id("C"),
          baseList: [new Ast.BaseType({ type: named("B"), arguments: [] })]
        })
    ).toThrow("Schema validation failed")
    expect(() => property(int, "X", { accessors: [get], expressionBody: num(1) })).toThrow("Schema validation failed")
    expect(() => property(int, "X", { expressionBody: num(1), initializer: num(1) })).toThrow(
      "Schema validation failed"
    )
    expect(
      () =>
        new Ast.FieldDeclaration({
          declaration: new Ast.VariableDeclaration({
            type: "var",
            variables: [new Ast.VariableDeclarator({ identifier: id("x"), initializer: num(1) })]
          })
        })
    ).toThrow("Schema validation failed")
    expect(
      () => new Ast.UsingDirective({ isGlobal: false, isStatic: true, alias: id("A"), target: named("System.Math") })
    ).toThrow("Schema validation failed")
    expect(() => new Ast.UsingDirective({ isGlobal: false, isStatic: false, target: int })).toThrow(
      "Schema validation failed"
    )
    expect(() => new Ast.CompilationUnit({ statements: [writeLine(num(1))], namespace: named("N") })).toThrow(
      "Schema validation failed"
    )
    expect(() => new Ast.CompilationUnit({ attributes: [attribute("A")] })).toThrow("Schema validation failed")
  })
})

layer(NodeServices.layer)("declarations under Roslyn", (roslyn) => {
  roslyn.effect("compiles the file", (ctx) => Roslyn.expectCompiles(ctx, print(library)))

  roslyn.effect("runs the declarations from top-level statements", (ctx) =>
    Roslyn.expectOutput(
      ctx,
      print(program),
      ["36", "6", "Circle { Radius = 2, Area = 12.566370614359172 }", "area 36", "False", "39.1415926535898", ""].join(
        "\n"
      )
    )
  )

  roslyn.effect("parses block namespaces and members without bodies", (ctx) =>
    Roslyn.expectParses(ctx, print(parsesOnly))
  )
})
