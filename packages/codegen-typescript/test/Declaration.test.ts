import { describe, it } from "@effect/vitest"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as Literal from "@thomasfosterau/effect-codegen-typescript/Literal"
import * as TypeScriptPrinter from "@thomasfosterau/effect-codegen-typescript/Printer"
import {
  binary,
  block,
  call,
  dot,
  expr,
  id,
  ident,
  keyword,
  name,
  num,
  number,
  objectLiteral,
  param,
  prop,
  property,
  ref,
  ret,
  str,
  string,
  typeParam,
  union,
  literal
} from "./utils/Build.ts"
import * as TypeScriptSyntax from "./utils/TypeScriptSyntax.ts"

const print = (node: Ast.SourceFile, width = 80): string => Printer.print(TypeScriptPrinter.sourceFile(node), { width })

const file = (...statements: ReadonlyArray<Ast.Statement>): Ast.SourceFile => new Ast.SourceFile({ statements })

const doc = (text: string): Trivia.Trivia =>
  new Trivia.Trivia({ leading: [new Trivia.DocComment({ text })], trailing: [] })

const self = new Ast.ThisExpression({})

const decorator = (expression: Ast.Expression): Ast.Decorator => new Ast.Decorator({ expression })

// One of every declaration, import and export, as a module.
const everyDeclaration: ReadonlyArray<Ast.Statement> = [
  new Ast.ImportDeclaration({ moduleSpecifier: str("./setup.ts") }),
  new Ast.ImportDeclaration({ name: id("React"), moduleSpecifier: str("react") }),
  new Ast.ImportDeclaration({
    name: id("lodash"),
    namedBindings: new Ast.NamedImports({
      elements: [
        new Ast.ImportSpecifier({ name: id("map") }),
        new Ast.ImportSpecifier({ propertyName: name("default"), name: id("other") }),
        new Ast.ImportSpecifier({ propertyName: str("a-b"), name: id("ab") }),
        new Ast.ImportSpecifier({ isTypeOnly: true, name: id("Options") })
      ]
    }),
    moduleSpecifier: str("lodash")
  }),
  new Ast.ImportDeclaration({
    namedBindings: new Ast.NamespaceImport({ name: id("path") }),
    moduleSpecifier: str("node:path")
  }),
  new Ast.ImportDeclaration({
    isTypeOnly: true,
    namedBindings: new Ast.NamedImports({ elements: [new Ast.ImportSpecifier({ name: id("Config") })] }),
    moduleSpecifier: str("./config.ts")
  }),
  new Ast.ImportDeclaration({
    name: id("data"),
    moduleSpecifier: str("./data.json"),
    attributes: [new Ast.ImportAttribute({ name: name("type"), value: str("json") })]
  }),
  new Ast.FunctionDeclaration({
    modifiers: ["export"],
    name: id("parse"),
    parameters: [param("input", string)],
    type: number
  }),
  new Ast.FunctionDeclaration({
    modifiers: ["export"],
    name: id("parse"),
    parameters: [param("input", number)],
    type: number
  }),
  new Ast.FunctionDeclaration({
    modifiers: ["export"],
    name: id("parse"),
    parameters: [param("input", union(string, number))],
    type: number,
    body: block(ret(call(ident("Number"), ident("input")))),
    trivia: doc("Reads a number.")
  }),
  new Ast.FunctionDeclaration({
    modifiers: ["async"],
    isGenerator: true,
    name: id("ticks"),
    typeParameters: [typeParam("T")],
    parameters: [param("value", ref("T"))],
    body: block(expr(new Ast.YieldExpression({ isDelegate: false, expression: ident("value") })))
  }),
  new Ast.ClassDeclaration({
    decorators: [decorator(ident("sealed")), decorator(call(dot(ident("Reflect"), "metadata"), str("kind")))],
    modifiers: ["export", "abstract"],
    name: id("Shape"),
    typeParameters: [typeParam("T", keyword("object"))],
    superclass: new Ast.ExpressionWithTypeArguments({ expression: ident("Base"), typeArguments: [ref("T")] }),
    implements: [ref("Drawable"), ref("Comparable", ref("Shape", ref("T")))],
    members: [
      new Ast.PropertyDeclaration({ modifiers: ["static"], name: name("count"), initializer: num(0) }),
      new Ast.PropertyDeclaration({ modifiers: ["private", "readonly"], name: name("id"), type: string }),
      new Ast.PropertyDeclaration({ name: name("label"), isOptional: true, type: string }),
      new Ast.PropertyDeclaration({ name: name("size"), isDefinite: true, type: number }),
      new Ast.PropertyDeclaration({ modifiers: ["declare"], name: name("kind"), type: string }),
      new Ast.PropertyDeclaration({ modifiers: ["accessor"], name: name("color"), initializer: str("red") }),
      new Ast.PropertyDeclaration({
        decorators: [decorator(ident("observable"))],
        name: new Ast.ComputedPropertyName({ expression: dot(ident("Symbol"), "species") }),
        type: string
      }),
      new Ast.IndexSignature({ name: id("key"), keyType: string, type: keyword("unknown") }),
      new Ast.ConstructorDeclaration({
        parameters: [
          new Ast.Parameter({ modifiers: ["public", "readonly"], name: id("name"), type: string }),
          param("id", string)
        ],
        body: block(expr(call(new Ast.SuperExpression({}))), expr(binary(dot(self, "id"), "=", ident("id")))),
        trivia: doc("Makes a shape.")
      }),
      new Ast.MethodDeclaration({ modifiers: ["abstract"], name: name("area"), type: number }),
      new Ast.MethodDeclaration({
        decorators: [decorator(binary(ident("first"), "??", ident("second")))],
        modifiers: ["override", "async"],
        name: name("draw"),
        parameters: [param("scale?", number)],
        body: block()
      }),
      new Ast.GetAccessorDeclaration({ name: name("description"), type: string, body: block(ret(str("shape"))) }),
      new Ast.SetAccessorDeclaration({ name: name("description"), parameter: param("value", string), body: block() }),
      new Ast.ClassStaticBlockDeclaration({ body: block(expr(binary(dot(ident("Shape"), "count"), "=", num(1)))) })
    ]
  }),
  new Ast.ClassDeclaration({ name: id("Empty"), members: [] }),
  new Ast.InterfaceDeclaration({
    modifiers: ["export"],
    name: id("Point"),
    typeParameters: [typeParam("T")],
    extends: [ref("Base"), ref("Tagged", literal("point"))],
    members: [
      prop("x", ref("T"), { readonly: true }),
      new Ast.PropertySignature({ name: name("y"), type: ref("T"), trivia: doc("The vertical coordinate.") }),
      new Ast.MethodSignature({ name: name("move"), parameters: [param("by", ref("T"))], type: ref("Point", ref("T")) })
    ]
  }),
  new Ast.InterfaceDeclaration({ name: id("Marker"), members: [] }),
  new Ast.TypeAliasDeclaration({
    modifiers: ["export"],
    name: id("Id"),
    typeParameters: [typeParam("T")],
    type: union(string, ref("T"))
  }),
  new Ast.EnumDeclaration({
    name: id("Color"),
    members: [
      new Ast.EnumMember({ name: name("Red") }),
      new Ast.EnumMember({ name: str("light-green"), initializer: num(2), trivia: doc("A string-named member.") })
    ]
  }),
  new Ast.EnumDeclaration({
    modifiers: ["export", "const"],
    name: id("Direction"),
    members: [new Ast.EnumMember({ name: name("Up"), initializer: str("UP") })]
  }),
  new Ast.ModuleDeclaration({
    modifiers: ["export"],
    name: [id("Geometry"), name("Units")],
    body: [
      new Ast.VariableStatement({
        modifiers: ["export"],
        declarationList: new Ast.VariableDeclarationList({
          kind: "const",
          declarations: [new Ast.VariableDeclaration({ name: id("scale"), initializer: num(2) })]
        })
      })
    ]
  }),
  new Ast.ModuleDeclaration({ modifiers: ["declare"], name: "global", body: [] }),
  new Ast.ExportDeclaration({
    exportClause: new Ast.NamedExports({
      elements: [
        new Ast.ExportSpecifier({ name: name("Color") }),
        new Ast.ExportSpecifier({ propertyName: name("Empty"), name: str("empty-class") }),
        new Ast.ExportSpecifier({ isTypeOnly: true, propertyName: name("Marker"), name: name("M") })
      ]
    })
  }),
  new Ast.ExportDeclaration({ moduleSpecifier: str("./a.ts") }),
  new Ast.ExportDeclaration({
    exportClause: new Ast.NamespaceExport({ name: name("b") }),
    moduleSpecifier: str("./b.ts")
  }),
  new Ast.ExportDeclaration({
    isTypeOnly: true,
    exportClause: new Ast.NamedExports({ elements: [new Ast.ExportSpecifier({ name: name("T") })] }),
    moduleSpecifier: str("./c.ts")
  }),
  new Ast.ExportAssignment({ expression: objectLiteral(property("version", num(1))) })
]

// What only an ambient context (a declaration file) allows.
const everyAmbientDeclaration: ReadonlyArray<Ast.Statement> = [
  new Ast.ImportEqualsDeclaration({
    name: id("fs"),
    moduleReference: new Ast.ExternalModuleReference({ expression: str("fs") })
  }),
  new Ast.ImportEqualsDeclaration({ name: id("Units"), moduleReference: [id("Geometry"), name("Units")] }),
  new Ast.ModuleDeclaration({ modifiers: ["declare"], name: str("untyped") }),
  new Ast.ModuleDeclaration({
    modifiers: ["declare"],
    name: str("lib"),
    body: [
      new Ast.FunctionDeclaration({ modifiers: ["export"], name: id("run"), type: keyword("void") }),
      new Ast.ClassDeclaration({
        modifiers: ["export"],
        name: id("Client"),
        members: [
          new Ast.ConstructorDeclaration({ parameters: [param("url", string)] }),
          new Ast.MethodDeclaration({ name: name("close"), type: keyword("void") })
        ]
      })
    ]
  }),
  new Ast.ExportAssignment({ isExportEquals: true, expression: ident("fs") })
]

describe("declarations", () => {
  it("prints every declaration", ({ expect }) => {
    expect(print(file(...everyDeclaration))).toMatchSnapshot()
  })

  it("parses every declaration", ({ expect }) => {
    expect(TypeScriptSyntax.errors({ "declarations.ts": print(file(...everyDeclaration)) })).toEqual([])
  })

  it("prints and parses ambient declarations", ({ expect }) => {
    const printed = print(file(...everyAmbientDeclaration))
    expect(printed).toMatchSnapshot()
    expect(TypeScriptSyntax.errors({ "ambient.d.ts": printed })).toEqual([])
  })

  it("puts a header comment before a blank line", ({ expect }) => {
    const node = new Ast.SourceFile({
      statements: [new Ast.ExportDeclaration({ exportClause: new Ast.NamedExports({ elements: [] }) })],
      trivia: new Trivia.Trivia({ leading: [new Trivia.LineComment({ text: "Generated." })], trailing: [] })
    })
    expect(print(node)).toBe("// Generated.\n\nexport {};")
  })
})

describe("validation", () => {
  it("refuses an anonymous function or class unless it is a default export", ({ expect }) => {
    expect(() => new Ast.FunctionDeclaration({ modifiers: ["export"], body: block() })).toThrow()
    expect(() => new Ast.ClassDeclaration({ modifiers: ["export"] })).toThrow()
    expect(print(file(new Ast.ClassDeclaration({ modifiers: ["export", "default"] })))).toBe("export default class {}")
  })

  it("refuses a type-only import with a default and named bindings", ({ expect }) => {
    expect(
      () =>
        new Ast.ImportDeclaration({
          isTypeOnly: true,
          name: id("A"),
          namedBindings: new Ast.NamespaceImport({ name: id("B") }),
          moduleSpecifier: str("m")
        })
    ).toThrow()
  })

  it("refuses `export *` without a module", ({ expect }) => {
    expect(() => new Ast.ExportDeclaration({})).toThrow()
  })

  it("refuses decorators in an object literal", ({ expect }) => {
    const decorated = new Ast.MethodDeclaration({ decorators: [decorator(ident("d"))], name: name("m"), body: block() })
    expect(() => objectLiteral(decorated)).toThrow()
  })
})

describe("grammar", () => {
  it("parenthesises a default export that starts with a function", ({ expect }) => {
    const fn = new Ast.FunctionExpression({ body: block() })
    const printed = print(file(new Ast.ExportAssignment({ expression: dot(fn, "name") })))
    expect(printed).toBe("export default (function () {}.name);")
    expect(TypeScriptSyntax.errors({ "default.ts": printed })).toEqual([])
  })

  it("parenthesises a decorator that isn't a name or a call of one", ({ expect }) => {
    const node = new Ast.ClassDeclaration({
      decorators: [
        decorator(dot(call(ident("a")), "b")),
        decorator(call(dot(dot(ident("a"), "b"), "c"), num(1))),
        decorator(new Ast.ElementAccessExpression({ expression: ident("a"), argumentExpression: num(0) }))
      ],
      name: id("A")
    })
    const printed = print(file(node))
    expect(printed).toBe("@(a().b)\n@a.b.c(1)\n@(a[0])\nclass A {}")
    expect(TypeScriptSyntax.errors({ "decorators.ts": printed })).toEqual([])
  })
})

describe("layout", () => {
  it("moves long heritage clauses to their own lines", ({ expect }) => {
    const node = new Ast.ClassDeclaration({
      name: id("SomeRatherLongClassName"),
      superclass: ident("SomeRatherLongBaseClass"),
      implements: [ref("FirstInterface"), ref("SecondInterface")]
    })
    expect(print(file(node))).toBe(
      "class SomeRatherLongClassName\n  extends SomeRatherLongBaseClass\n  implements FirstInterface, SecondInterface {}"
    )
  })

  it("breaks a long union in a type alias before each member", ({ expect }) => {
    const node = new Ast.TypeAliasDeclaration({
      name: id("Event"),
      type: union(literal("pointerdown"), literal("pointermove"), literal("pointerup"), literal("pointercancel"))
    })
    expect(print(file(node), 60)).toBe(
      'type Event =\n  | "pointerdown"\n  | "pointermove"\n  | "pointerup"\n  | "pointercancel";'
    )
  })

  it("breaks a long import list one name per line", ({ expect }) => {
    const node = new Ast.ImportDeclaration({
      namedBindings: new Ast.NamedImports({
        elements: Array.from({ length: 6 }, (_, index) => new Ast.ImportSpecifier({ name: id(`someExport${index}`) }))
      }),
      moduleSpecifier: str("./some/module.ts")
    })
    expect(print(file(node))).toMatchSnapshot()
  })
})

describe("end to end", { concurrent: false }, () => {
  const point = ref("Point")

  const geometry = file(
    new Ast.InterfaceDeclaration({
      modifiers: ["export"],
      name: id("Point"),
      members: [prop("x", number, { readonly: true }), prop("y", number, { readonly: true })],
      trivia: doc("A point in the plane.")
    }),
    new Ast.TypeAliasDeclaration({
      modifiers: ["export"],
      name: id("Kind"),
      type: union(literal("circle"), literal("square"))
    }),
    new Ast.ClassDeclaration({
      modifiers: ["export", "abstract"],
      name: id("Shape"),
      members: [
        new Ast.ConstructorDeclaration({
          parameters: [new Ast.Parameter({ modifiers: ["readonly"], name: id("origin"), type: point })],
          body: block()
        }),
        new Ast.MethodDeclaration({ modifiers: ["abstract"], name: name("area"), type: number }),
        new Ast.MethodDeclaration({
          name: name("describe"),
          type: string,
          body: block(
            ret(
              new Ast.TemplateExpression({
                head: "area ",
                spans: [new Ast.TemplateSpan({ expression: call(dot(self, "area")), text: "" })]
              })
            )
          )
        })
      ]
    }),
    new Ast.ClassDeclaration({
      modifiers: ["export"],
      name: id("Circle"),
      superclass: ident("Shape"),
      members: [
        new Ast.PropertyDeclaration({ modifiers: ["readonly"], name: name("kind"), initializer: str("circle") }),
        new Ast.ConstructorDeclaration({
          parameters: [
            param("origin", point),
            new Ast.Parameter({ modifiers: ["private", "readonly"], name: id("radius"), type: number })
          ],
          body: block(expr(call(new Ast.SuperExpression({}), ident("origin"))))
        }),
        new Ast.MethodDeclaration({
          modifiers: ["override"],
          name: name("area"),
          type: number,
          body: block(ret(binary(dot(ident("Math"), "PI"), "*", binary(dot(self, "radius"), "**", Literal.number(2)))))
        })
      ]
    }),
    new Ast.EnumDeclaration({
      modifiers: ["export"],
      name: id("Unit"),
      members: [new Ast.EnumMember({ name: name("Metre"), initializer: Literal.number(1) })]
    })
  )

  const main = file(
    new Ast.ImportDeclaration({
      namedBindings: new Ast.NamedImports({
        elements: [
          new Ast.ImportSpecifier({ name: id("Circle") }),
          new Ast.ImportSpecifier({ isTypeOnly: true, name: id("Point") })
        ]
      }),
      moduleSpecifier: str("./geometry.ts")
    }),
    new Ast.VariableStatement({
      modifiers: ["export"],
      declarationList: new Ast.VariableDeclarationList({
        kind: "const",
        declarations: [
          new Ast.VariableDeclaration({
            name: id("origin"),
            type: point,
            initializer: objectLiteral(property("x", num(0)), property("y", num(0)))
          })
        ]
      })
    }),
    new Ast.FunctionDeclaration({
      modifiers: ["export"],
      name: id("unitCircle"),
      type: string,
      body: block(
        ret(
          call(
            dot(
              new Ast.NewExpression({ expression: ident("Circle"), arguments: [ident("origin"), num(1)] }),
              "describe"
            )
          )
        )
      )
    })
  )

  it("prints a small program", ({ expect }) => {
    expect(print(geometry)).toMatchSnapshot()
    expect(print(main)).toMatchSnapshot()
  })

  it(
    "type-checks the program",
    ({ expect }) => {
      expect(TypeScriptSyntax.checkErrors({ "geometry.ts": print(geometry), "main.ts": print(main) })).toEqual([])
    },
    TypeScriptSyntax.checkTimeout
  )
})
