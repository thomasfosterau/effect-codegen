/**
 * Prints Kotlin syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made, and parentheses go in wherever the grammar needs them.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as P from "effect/Predicate"
import type * as Ast from "./Ast.ts"
import * as Identifier from "./Identifier.ts"

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/**
 * A delimited, comma-separated list that stays on one line when it fits and
 * otherwise puts each item on its own line with a trailing comma.
 */
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(items)
    ? Doc.group(
        Doc.concat(
          Doc.text(open),
          Doc.indent(
            Doc.concat(Doc.softline, Doc.join(items, Doc.concat(Doc.text(","), Doc.line)), Doc.ifBreak(Doc.text(",")))
          ),
          Doc.softline,
          Doc.text(close)
        )
      )
    : Doc.text(`${open}${close}`)

// ---------------------------------------------------------------------------
// Annotations
// ---------------------------------------------------------------------------

/**
 * @since 0.0.0
 * @category annotations
 */
export const annotation = (node: Ast.Annotation): Doc.Doc => Doc.concat(Doc.text("@"), userType(node.type))

const annotations = (nodes: ReadonlyArray<Ast.Annotation>): Doc.Doc =>
  Doc.concat(...Arr.map(nodes, (node) => Doc.concat(annotation(node), Doc.text(" "))))

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const variance = (value: Ast.Variance): Doc.Doc => (value === "invariant" ? Doc.empty : Doc.text(`${value} `))

/**
 * @since 0.0.0
 * @category types
 */
export const typeArgument = (node: Ast.TypeArgument): Doc.Doc =>
  Match.valueTags(node, {
    TypeProjection: (projection) => Doc.concat(variance(projection.variance), type(projection.type)),
    StarProjection: () => Doc.text("*")
  })

const typeArguments = (nodes: ReadonlyArray<Ast.TypeArgument>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes) ? list("<", Arr.map(nodes, typeArgument), ">") : Doc.empty

const userType = (node: Ast.UserType): Doc.Doc =>
  Doc.join(
    Arr.map(node.segments, (segment) =>
      Doc.concat(Identifier.print(segment.name), typeArguments(segment.typeArguments))
    ),
    Doc.text(".")
  )

const parenthesized = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// A function, annotated or definitely non-nullable type can't be followed by
// `?` or `.`: the suffix would bind to its last part, or not parse.
const needsParensBeforeSuffix = (node: Ast.Type): boolean =>
  P.isTagged(node, "FunctionType") || P.isTagged(node, "AnnotatedType") || P.isTagged(node, "DefinitelyNonNullableType")

const operand = (node: Ast.Type): Doc.Doc => (needsParensBeforeSuffix(node) ? parenthesized(type(node)) : type(node))

const functionTypeParameter = (node: Ast.FunctionTypeParameter): Doc.Doc =>
  node.name === undefined ? type(node.type) : Doc.concat(Identifier.print(node.name), Doc.text(": "), type(node.type))

const functionType = (node: Ast.FunctionType): Doc.Doc =>
  Doc.concat(
    node.isSuspend ? Doc.text("suspend ") : Doc.empty,
    node.receiver === undefined ? Doc.empty : Doc.concat(operand(node.receiver), Doc.text(".")),
    list("(", Arr.map(node.parameters, functionTypeParameter), ")"),
    Doc.text(" -> "),
    type(node.returnType)
  )

/**
 * Prints a type, parenthesising a part wherever the grammar would otherwise
 * read it differently.
 *
 * @since 0.0.0
 * @category types
 */
export const type = (node: Ast.Type): Doc.Doc =>
  Match.valueTags(node, {
    UserType: userType,
    NullableType: (nullable) => Doc.concat(operand(nullable.type), Doc.text("?")),
    FunctionType: functionType,
    AnnotatedType: (annotated) => Doc.concat(annotations(annotated.annotations), type(annotated.type)),
    DefinitelyNonNullableType: (definite) => Doc.concat(userType(definite.type), Doc.text(" & Any"))
  })

// ---------------------------------------------------------------------------
// Type parameters
// ---------------------------------------------------------------------------

const bound = (node: { readonly bound?: Ast.Type }): Doc.Doc =>
  node.bound === undefined ? Doc.empty : Doc.concat(Doc.text(" : "), type(node.bound))

/**
 * @since 0.0.0
 * @category type parameters
 */
export const typeParameter = (node: Ast.TypeParameter): Doc.Doc =>
  Doc.concat(
    annotations(node.annotations),
    node.isReified ? Doc.text("reified ") : Doc.empty,
    variance(node.variance),
    Identifier.print(node.name),
    bound(node)
  )

/**
 * Prints a declaration's type parameter list, `<T, out R : Any>`, or
 * nothing when there are none.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const typeParameters = (nodes: ReadonlyArray<Ast.TypeParameter>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes) ? list("<", Arr.map(nodes, typeParameter), ">") : Doc.empty

/**
 * Prints a `where` clause, starting with a space, or nothing when there are
 * no constraints. A long clause breaks after `where`, one constraint per line.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const typeConstraints = (nodes: ReadonlyArray<Ast.TypeConstraint>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes)
    ? Doc.group(
        Doc.concat(
          Doc.text(" where"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.join(
                Arr.map(nodes, (node) =>
                  Doc.concat(annotations(node.annotations), Identifier.print(node.name), bound(node))
                ),
                Doc.concat(Doc.text(","), Doc.line)
              )
            )
          )
        )
      )
    : Doc.empty
