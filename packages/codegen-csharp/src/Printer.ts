/**
 * Prints C# syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made, and parentheses go in wherever the grammar needs them.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as Order from "effect/Order"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Ast from "./Ast.ts"
import * as Identifier from "./Identifier.ts"

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/**
 * A delimited, comma-separated list that stays on one line when it fits and
 * otherwise puts each item on its own line. C# allows no trailing comma in
 * most lists, so there is none.
 */
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(items)
    ? Doc.group(
        Doc.concat(
          Doc.text(open),
          Doc.indent(Doc.concat(Doc.softline, Doc.join(items, Doc.concat(Doc.text(","), Doc.line)))),
          Doc.softline,
          Doc.text(close)
        )
      )
    : Doc.text(`${open}${close}`)

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const typeArgument = (node: Ast.TypeArgument): Doc.Doc =>
  P.isTagged(node, "OmittedTypeArgument") ? Doc.empty : type(node)

// `Dictionary<,>`: omitted arguments print as bare commas.
const typeArgumentList = (nodes: ReadonlyArray<Ast.TypeArgument>): Doc.Doc =>
  Arr.every(nodes, P.isTagged("OmittedTypeArgument"))
    ? Doc.text(`<${",".repeat(nodes.length - 1)}>`)
    : list("<", Arr.map(nodes, typeArgument), ">")

/**
 * Prints a name: `x`, `List<int>`, `global::System.Console`.
 *
 * @since 0.0.0
 * @category names
 */
export const name = (node: Ast.Name): Doc.Doc =>
  Match.valueTags(node, {
    IdentifierName: (identifierName) => Identifier.print(identifierName.identifier),
    GenericName: (generic) => Doc.concat(Identifier.print(generic.identifier), typeArgumentList(generic.typeArguments)),
    AliasQualifiedName: (qualified) =>
      Doc.concat(
        P.isString(qualified.alias) ? Doc.text(qualified.alias) : Identifier.print(qualified.alias),
        Doc.text("::"),
        name(qualified.name)
      ),
    QualifiedName: (qualified) => Doc.concat(name(qualified.left), Doc.text("."), name(qualified.right))
  })

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const rank = (dimensions: number): string => `[${",".repeat(dimensions - 1)}]`

// An array of arrays prints its outermost ranks first: `int[][,]` is an
// array of two-dimensional arrays.
const arrayParts = (node: Ast.Type, ranks: ReadonlyArray<number>): readonly [Ast.Type, ReadonlyArray<number>] =>
  Schema.is(Ast.ArrayType)(node) ? arrayParts(node.elementType, [...ranks, ...node.ranks]) : [node, ranks]

const arrayType = (node: Ast.ArrayType): Doc.Doc => {
  const [element, ranks] = arrayParts(node, [])
  return Doc.concat(type(element), Doc.text(Arr.map(ranks, rank).join("")))
}

const refKind = (kind: Ast.FunctionPointerRefKind): Doc.Doc => (kind === "none" ? Doc.empty : Doc.text(`${kind} `))

const callingConvention = (node: Ast.FunctionPointerType): Doc.Doc =>
  Match.value(node.callingConvention).pipe(
    Match.when("default", () => Doc.empty),
    Match.when("managed", () => Doc.text(" managed")),
    Match.orElse(() =>
      Doc.concat(
        Doc.text(" unmanaged"),
        Arr.isReadonlyArrayNonEmpty(node.unmanagedConventions)
          ? list("[", Arr.map(node.unmanagedConventions, Identifier.print), "]")
          : Doc.empty
      )
    )
  )

const functionPointerType = (node: Ast.FunctionPointerType): Doc.Doc =>
  Doc.concat(
    Doc.text("delegate*"),
    callingConvention(node),
    list(
      "<",
      Arr.map(node.parameters, (parameter) => Doc.concat(refKind(parameter.refKind), type(parameter.type))),
      ">"
    )
  )

const tupleType = (node: Ast.TupleType): Doc.Doc =>
  list(
    "(",
    Arr.map(node.elements, (element) =>
      element.identifier === undefined
        ? type(element.type)
        : Doc.concat(type(element.type), Doc.text(" "), Identifier.print(element.identifier))
    ),
    ")"
  )

/**
 * Prints a type.
 *
 * @since 0.0.0
 * @category types
 */
export const type = (node: Ast.Type): Doc.Doc =>
  Match.valueTags(node, {
    IdentifierName: name,
    GenericName: name,
    AliasQualifiedName: name,
    QualifiedName: name,
    PredefinedType: (predefined) => Doc.text(predefined.keyword),
    ArrayType: arrayType,
    PointerType: (pointer) => Doc.concat(type(pointer.elementType), Doc.text("*")),
    NullableType: (nullable) => Doc.concat(type(nullable.elementType), Doc.text("?")),
    TupleType: tupleType,
    FunctionPointerType: functionPointerType,
    RefType: (ref) => Doc.concat(Doc.text(ref.isReadOnly ? "ref readonly " : "ref "), type(ref.type)),
    ScopedType: (scoped) => Doc.concat(Doc.text("scoped "), type(scoped.type))
  })

// ---------------------------------------------------------------------------
// Type parameters
// ---------------------------------------------------------------------------

/**
 * Prints a type parameter list, `<T, out TResult>`, or nothing when there
 * are none.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const typeParameterList = (nodes: ReadonlyArray<Ast.TypeParameter>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes)
    ? list(
        "<",
        Arr.map(nodes, (node) =>
          Doc.concat(Doc.text(node.variance === "none" ? "" : `${node.variance} `), Identifier.print(node.identifier))
        ),
        ">"
      )
    : Doc.empty

// Where each kind of constraint must go in a clause.
const constraintRank = (node: Ast.TypeParameterConstraint): number =>
  Match.valueTags(node, {
    ClassOrStructConstraint: () => 0,
    KeywordConstraint: () => 0,
    TypeConstraint: () => 1,
    ConstructorConstraint: () => 2,
    AllowsRefStructConstraint: () => 3
  })

const constraint = (node: Ast.TypeParameterConstraint): Doc.Doc =>
  Match.valueTags(node, {
    ClassOrStructConstraint: (classOrStruct) => Doc.text(`${classOrStruct.kind}${classOrStruct.isNullable ? "?" : ""}`),
    KeywordConstraint: (keyword) => Doc.text(keyword.keyword),
    TypeConstraint: (typeConstraint) => type(typeConstraint.type),
    ConstructorConstraint: () => Doc.text("new()"),
    AllowsRefStructConstraint: () => Doc.text("allows ref struct")
  })

const byRank = Order.mapInput(Order.Number, constraintRank)

const constraintClause = (node: Ast.TypeParameterConstraintClause): Doc.Doc =>
  Doc.concat(
    Doc.text("where "),
    Identifier.print(node.name),
    Doc.text(" : "),
    Doc.join(Arr.map(Arr.sort(node.constraints, byRank), constraint), Doc.text(", "))
  )

/**
 * Prints `where` clauses, each on its own indented line after a space or
 * line break, or nothing when there are none.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const constraintClauses = (nodes: ReadonlyArray<Ast.TypeParameterConstraintClause>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes)
    ? Doc.indent(Doc.concat(...Arr.map(nodes, (node) => Doc.concat(Doc.line, constraintClause(node)))))
    : Doc.empty
