import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, it, layer } from "@effect/vitest"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-kotlin/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-kotlin/Literal"
import * as Printer from "@thomasfosterau/effect-codegen-kotlin/Printer"
import * as Array from "effect/Array"
import * as String from "effect/String"
import { binary, block, call, dot, fn, id, int, lambda, name, nullable, returns, type, val } from "./utils/Build.ts"
import * as KotlinSyntax from "./utils/KotlinSyntax.ts"

const print = (node: Ast.Declaration): string => CorePrinter.print(Printer.declaration(node))

const [intType, stringType, unit] = [type("Int"), type("String"), type("Unit")]

const parameter = (
  text: string,
  of: Ast.Type,
  options?: Omit<ConstructorParameters<typeof Ast.Parameter>[0], "name" | "type">
): Ast.Parameter => new Ast.Parameter({ ...options, name: id(text), type: of })

const path = (dotted: string): Array.NonEmptyReadonlyArray<ReturnType<typeof id>> =>
  Array.map(String.split(dotted, "."), id)

const annotation = (text: string, ...args: ReadonlyArray<Ast.Expression>): Ast.Annotation =>
  new Ast.Annotation({
    type: type(text),
    arguments: Array.map(args, (expression) => new Ast.ValueArgument({ isSpread: false, expression }))
  })

const declarations: ReadonlyArray<readonly [Ast.Declaration, string]> = [
  [
    new Ast.FunctionDeclaration({
      modifiers: ["inline", "public"],
      typeParameters: [
        new Ast.TypeParameter({ annotations: [], isReified: true, variance: "invariant", name: id("T") })
      ],
      receiver: type("List", type("T")),
      name: id("firstOf"),
      returnType: nullable(type("T")),
      body: call("firstOrNull")
    }),
    "public inline fun <reified T> List<T>.firstOf(): T? = firstOrNull()"
  ],
  [
    new Ast.FunctionDeclaration({
      modifiers: ["suspend"],
      name: id("load"),
      parameters: [
        parameter("id", stringType),
        parameter("retries", intType, { defaultValue: int(3) }),
        parameter("tags", stringType, { modifiers: ["vararg"] }),
        parameter("onDone", fn([], unit), { modifiers: ["noinline"] })
      ],
      body: block(returns())
    }),
    "suspend fun load(\n  id: String,\n  retries: Int = 3,\n  vararg tags: String,\n  noinline onDone: () -> Unit,\n) {\n  return\n}"
  ],
  [
    new Ast.FunctionDeclaration({ modifiers: ["abstract", "protected"], name: id("render"), returnType: unit }),
    "protected abstract fun render(): Unit"
  ],
  [
    new Ast.FunctionDeclaration({
      annotations: [annotation("Composable")],
      modifiers: ["override"],
      name: id("Content"),
      body: block()
    }),
    "@Composable\noverride fun Content() {}"
  ],
  [
    new Ast.Property({
      modifiers: ["const", "private"],
      isVar: false,
      name: id("MAX"),
      initializer: int(10)
    }),
    "private const val MAX = 10"
  ],
  [
    new Ast.Property({
      isVar: true,
      name: id("count"),
      delegate: call("mutableStateOf", [int(0)])
    }),
    "var count by mutableStateOf(0)"
  ],
  [
    new Ast.Property({
      isVar: true,
      name: id("name"),
      type: stringType,
      initializer: Ast.string(""),
      getter: new Ast.PropertyGetter({ body: dot(name("field"), call("trim")) }),
      setter: new Ast.PropertySetter({ modifiers: ["private"] })
    }),
    'var name: String = ""\n  get() = field.trim()\n  private set'
  ],
  [
    new Ast.Property({
      isVar: false,
      receiver: stringType,
      name: id("isBlankish"),
      type: type("Boolean"),
      getter: new Ast.PropertyGetter({
        annotations: [annotation("JvmName", Ast.string("blankish"))],
        body: block(returns(binary(dot(name("length"), "inc"), "<", int(2))))
      }),
      setter: new Ast.PropertySetter({ parameter: id("next"), body: block() })
    }),
    'val String.isBlankish: Boolean\n  @JvmName("blankish") get() {\n    return length.inc < 2\n  }\n  set(next) {}'
  ],
  [
    new Ast.TypeAlias({
      name: id("Handler"),
      typeParameters: [
        new Ast.TypeParameter({ annotations: [], isReified: false, variance: "invariant", name: id("T") })
      ],
      type: fn([type("T")], unit)
    }),
    "typealias Handler<T> = (T) -> Unit"
  ],
  [
    new Ast.ClassDeclaration({
      modifiers: ["data"],
      kind: "class",
      name: id("Point"),
      primaryConstructor: new Ast.PrimaryConstructor({
        parameters: [parameter("x", intType, { binding: "val" }), parameter("y", intType, { binding: "val" })]
      })
    }),
    "data class Point(val x: Int, val y: Int)"
  ],
  [
    new Ast.ClassDeclaration({
      annotations: [annotation("JvmInline")],
      modifiers: ["value"],
      kind: "class",
      name: id("UserId"),
      primaryConstructor: new Ast.PrimaryConstructor({
        modifiers: ["private"],
        parameters: [parameter("raw", stringType, { binding: "val" })]
      })
    }),
    "@JvmInline\nvalue class UserId private constructor(val raw: String)"
  ],
  [
    new Ast.ClassDeclaration({
      modifiers: ["sealed"],
      kind: "interface",
      name: id("Shape"),
      body: new Ast.ClassBody({
        members: [
          new Ast.ClassDeclaration({
            modifiers: ["data"],
            kind: "class",
            name: id("Circle"),
            primaryConstructor: new Ast.PrimaryConstructor({
              parameters: [parameter("radius", type("Double"), { binding: "val" })]
            }),
            superTypes: [new Ast.SuperType({ type: type("Shape") })]
          }),
          new Ast.ObjectDeclaration({
            modifiers: ["data"],
            name: id("Empty"),
            superTypes: [new Ast.SuperType({ type: type("Shape") })]
          })
        ]
      })
    }),
    "sealed interface Shape {\n  data class Circle(val radius: Double) : Shape\n\n  data object Empty : Shape\n}"
  ],
  [
    new Ast.ClassDeclaration({
      modifiers: ["enum"],
      kind: "class",
      name: id("Direction"),
      primaryConstructor: new Ast.PrimaryConstructor({ parameters: [parameter("dx", intType, { binding: "val" })] }),
      body: new Ast.ClassBody({
        enumEntries: [
          new Ast.EnumEntry({
            name: id("LEFT"),
            arguments: [new Ast.ValueArgument({ isSpread: false, expression: int(-1) })]
          }),
          new Ast.EnumEntry({
            name: id("RIGHT"),
            arguments: [new Ast.ValueArgument({ isSpread: false, expression: int(1) })],
            body: new Ast.ClassBody({
              members: [
                new Ast.FunctionDeclaration({ modifiers: ["override"], name: id("toString"), body: Ast.string("→") })
              ]
            })
          })
        ],
        members: [
          new Ast.FunctionDeclaration({
            name: id("flip"),
            returnType: type("Direction"),
            body: new Ast.IfExpression({
              condition: binary(new Ast.ThisExpression({}), "==", name("LEFT")),
              thenBranch: name("RIGHT"),
              elseBranch: name("LEFT")
            })
          })
        ]
      })
    }),
    'enum class Direction(val dx: Int) {\n  LEFT(-1),\n  RIGHT(1) {\n    override fun toString() = "→"\n  };\n\n  fun flip(): Direction = if (this == LEFT) RIGHT else LEFT\n}'
  ],
  [
    new Ast.ClassDeclaration({
      modifiers: ["abstract", "internal"],
      kind: "class",
      name: id("Repository"),
      typeParameters: [
        new Ast.TypeParameter({ annotations: [], isReified: false, variance: "out", name: id("T"), bound: type("Any") })
      ],
      superTypes: [
        new Ast.SuperTypeCall({
          type: type("Base"),
          arguments: [new Ast.ValueArgument({ isSpread: false, expression: Ast.string("repo") })]
        }),
        new Ast.DelegatedSuperType({ type: type("AutoCloseable"), delegate: name("resource") })
      ],
      body: new Ast.ClassBody({
        members: [
          new Ast.Property({
            modifiers: ["lateinit", "private"],
            isVar: true,
            name: id("cache"),
            type: type("Map", stringType, type("T"))
          }),
          val("label", Ast.string("repo")),
          new Ast.AnonymousInitializer({ body: block(call("println", [name("label")])) }),
          new Ast.SecondaryConstructor({
            parameters: [parameter("name", stringType)],
            delegation: { target: "this", arguments: [] }
          }),
          new Ast.ObjectDeclaration({
            modifiers: ["companion"],
            body: new Ast.ClassBody({ members: [val("TAG", Ast.string("Repository"))] })
          })
        ]
      })
    }),
    [
      "internal abstract class Repository<out T : Any> :",
      '  Base("repo"),',
      "  AutoCloseable by resource {",
      "  private lateinit var cache: Map<String, T>",
      '  val label = "repo"',
      "",
      "  init {",
      "    println(label)",
      "  }",
      "",
      "  constructor(name: String) : this()",
      "",
      "  companion object {",
      '    val TAG = "Repository"',
      "  }",
      "}"
    ].join("\n")
  ],
  [
    new Ast.ClassDeclaration({
      modifiers: ["fun"],
      kind: "interface",
      name: id("Listener"),
      body: new Ast.ClassBody({
        members: [new Ast.FunctionDeclaration({ name: id("onEvent"), parameters: [parameter("event", stringType)] })]
      })
    }),
    "fun interface Listener {\n  fun onEvent(event: String)\n}"
  ],
  [
    new Ast.ClassDeclaration({ modifiers: ["inner"], kind: "class", name: id("Node"), body: new Ast.ClassBody({}) }),
    "inner class Node {}"
  ]
]

// A small Compose screen, the shape of code a UI generator emits.
const screen = new Ast.SourceFile({
  trivia: new Trivia.Trivia({
    leading: [new Trivia.LineComment({ text: "Generated code: do not edit." })],
    trailing: []
  }),
  annotations: [annotation("Suppress", Ast.string("FunctionName"))],
  packageName: path("com.example.counter"),
  imports: [
    new Ast.ImportDirective({ path: path("androidx.compose.foundation.layout"), isAllUnder: true }),
    new Ast.ImportDirective({ path: path("androidx.compose.material3.Button"), isAllUnder: false }),
    new Ast.ImportDirective({ path: path("androidx.compose.material3.Text"), isAllUnder: false }),
    new Ast.ImportDirective({ path: path("androidx.compose.runtime"), isAllUnder: true }),
    new Ast.ImportDirective({ path: path("androidx.compose.ui.Modifier"), isAllUnder: false }),
    new Ast.ImportDirective({ path: path("androidx.compose.ui.unit.dp"), isAllUnder: false }),
    new Ast.ImportDirective({ path: path("kotlin.math.max"), isAllUnder: false, alias: id("maxOf") })
  ],
  declarations: [
    new Ast.ClassDeclaration({
      modifiers: ["data"],
      kind: "class",
      name: id("CounterState"),
      primaryConstructor: new Ast.PrimaryConstructor({
        parameters: [
          parameter("count", intType, { binding: "val", defaultValue: int(0) }),
          parameter("step", intType, { binding: "val", defaultValue: int(1) })
        ]
      })
    }),
    new Ast.FunctionDeclaration({
      trivia: new Trivia.Trivia({
        leading: [new Trivia.DocComment({ text: "A counter that never goes below zero." })],
        trailing: []
      }),
      annotations: [annotation("Composable")],
      name: id("Counter"),
      parameters: [
        parameter("initial", type("CounterState")),
        parameter("modifier", type("Modifier"), { defaultValue: name("Modifier") })
      ],
      body: block(
        new Ast.Property({
          isVar: true,
          name: id("state"),
          delegate: call("remember", [], lambda([], call("mutableStateOf", [name("initial")])))
        }),
        call(
          "Column",
          [["modifier", dot(name("modifier"), call("padding", [dot(int(16), "dp")]))]],
          lambda(
            [],
            call("Text", [
              new Ast.StringTemplate({
                raw: false,
                entries: [new Ast.BlockStringTemplateEntry({ expression: dot(name("state"), "count") })]
              })
            ]),
            call(
              "Button",
              [
                [
                  "onClick",
                  lambda(
                    [],
                    new Ast.Assignment({
                      target: name("state"),
                      operator: "=",
                      value: dot(
                        name("state"),
                        call("copy", [
                          [
                            "count",
                            call("maxOf", [
                              Literal.integer(0n),
                              binary(dot(name("state"), "count"), "-", dot(name("state"), "step"))
                            ])
                          ]
                        ])
                      )
                    })
                  )
                ]
              ],
              lambda([], call("Text", [Ast.string("Decrement")]))
            )
          )
        )
      )
    })
  ]
})

describe("declarations", () => {
  it("prints each declaration", ({ expect }) => {
    expect(Array.map(declarations, ([node]) => print(node))).toEqual(Array.map(declarations, ([, printed]) => printed))
  })

  it("prints a whole source file", ({ expect }) => {
    expect(CorePrinter.print(Printer.sourceFile(screen))).toMatchSnapshot()
  })

  it("prints an empty source file as a blank line", ({ expect }) => {
    expect(CorePrinter.print(Printer.sourceFile(new Ast.SourceFile({})))).toBe("\n")
  })

  it("refuses a property with both an initializer and a delegate, and an aliased star import", ({ expect }) => {
    expect(
      () => new Ast.Property({ isVar: false, name: id("x"), initializer: int(1), delegate: call("lazy") })
    ).toThrow("Schema validation failed")
    expect(() => new Ast.ImportDirective({ path: path("a.b"), isAllUnder: true, alias: id("c") })).toThrow(
      "Schema validation failed"
    )
  })
})

layer(NodeServices.layer)("Kotlin syntax", (syntax) => {
  syntax.effect(
    "parses every declaration and the source file",
    (ctx) =>
      KotlinSyntax.check(ctx, {
        "declarations.kt": `${Array.map(declarations, ([node]) => print(node)).join("\n\n")}\n`,
        "Counter.kt": CorePrinter.print(Printer.sourceFile(screen))
      }),
    KotlinSyntax.timeout
  )
})
