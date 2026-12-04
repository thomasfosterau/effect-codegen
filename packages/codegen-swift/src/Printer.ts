/**
 * Prints Swift syntax nodes as `Doc`s, which the core `Printer` lays out.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as P from "effect/Predicate"
import type * as Ast from "./Ast.ts"
import { printString } from "./internal/string.ts"

const radixPrefix: Record<Ast.Radix, readonly [prefix: string, base: number]> = {
  binary: ["0b", 2],
  octal: ["0o", 8],
  decimal: ["", 10],
  hexadecimal: ["0x", 16]
}

const integerText = (node: Ast.IntegerLiteralExpr): string => {
  const [prefix, base] = radixPrefix[node.radix ?? "decimal"]
  const value = node.value.value
  if (base === 10) {
    return Literal.integerText(value)
  }
  const sign = value < 0n ? "-" : ""
  const magnitude = value < 0n ? -value : value
  return `${sign}${prefix}${magnitude.toString(base).toUpperCase()}`
}

const labeled = (node: Ast.LabeledExpr): Doc.Doc =>
  Doc.concat(node.label === undefined ? Doc.empty : Doc.text(`${node.label.text}: `), expr(node.expression))

/**
 * Prints an expression.
 *
 * @since 0.0.0
 * @category printing
 */
export const expr = (node: Ast.Expr): Doc.Doc =>
  Match.valueTags(node, {
    DeclReferenceExpr: (ref) => Doc.text(ref.baseName.text),
    IntegerLiteralExpr: (lit) => Doc.text(integerText(lit)),
    FloatLiteralExpr: (lit) => Doc.text(Literal.floatText(lit.value.value)),
    BooleanLiteralExpr: (lit) => Doc.text(lit.value.value ? "true" : "false"),
    NilLiteralExpr: () => Doc.text("nil"),
    StringLiteralExpr: (lit) =>
      printString(lit, (segment) => Doc.join(Arr.map(segment.expressions, labeled), Doc.text(", ")))
  })

// Types -----------------------------------------------------------------------

// A comma-separated list between brackets: on one line when it fits,
// otherwise one item per line.
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string): Doc.Doc =>
  Doc.enclose(Doc.join(items, Doc.concat(Doc.text(","), Doc.line)), Doc.text(open), Doc.text(close))

const genericArguments = (node: { readonly genericArguments?: ReadonlyArray<Ast.Type> }): Doc.Doc =>
  node.genericArguments === undefined ? Doc.empty : list("<", Arr.map(node.genericArguments, type), ">")

// `Type` and `Protocol` after a dot would read as a metatype.
const memberName = (name: Ast.MemberType["name"]): string =>
  name.text === "Type" || name.text === "Protocol" ? `\`${name.text}\`` : name.text

// Types that bind loosely and need parentheses before a postfix `?`, `!` or
// `.Type`: `(() -> Void)?`, `(any P).Type`, `(A & B)?`.
const isLoose = (node: Ast.Type): boolean =>
  P.isTagged(node, "FunctionType") ||
  P.isTagged(node, "SomeOrAnyType") ||
  P.isTagged(node, "CompositionType") ||
  P.isTagged(node, "AttributedType") ||
  P.isTagged(node, "PackExpansionType") ||
  P.isTagged(node, "PackElementType")

const postfixBase = (node: Ast.Type): Doc.Doc =>
  isLoose(node) ? Doc.concat(Doc.text("("), type(node), Doc.text(")")) : type(node)

const tupleTypeElement = (node: Ast.TupleTypeElement): Doc.Doc => {
  const names = Arr.filter([node.firstName, node.secondName], P.isNotUndefined)
  const label = Arr.match(names, {
    onEmpty: () => "",
    onNonEmpty: (all) => `${Arr.map(all, (n) => (P.isString(n) ? n : n.text)).join(" ")}: `
  })
  return Doc.concat(Doc.text(label), type(node.type), Doc.text(node.ellipsis === true ? "..." : ""))
}

/**
 * Prints `async` and `throws`, each with a leading space.
 *
 * @since 0.0.0
 * @category printing
 */
export const effectSpecifiers = (node: Ast.EffectSpecifiers): Doc.Doc => {
  const thrown = node.throws
  return Doc.concat(
    Doc.text(node.async === true ? " async" : ""),
    thrown === undefined || thrown === false
      ? Doc.empty
      : thrown === true
        ? Doc.text(" throws")
        : Doc.concat(Doc.text(" throws("), type(thrown), Doc.text(")"))
  )
}

/**
 * Prints an attribute: `@name` and its arguments, if any.
 *
 * @since 0.0.0
 * @category printing
 */
export const attribute = (node: Ast.Attribute): Doc.Doc =>
  Doc.concat(
    Doc.text("@"),
    type(node.attributeName),
    node.arguments === undefined ? Doc.empty : list("(", Arr.map(node.arguments, labeled), ")")
  )

/**
 * Prints a type.
 *
 * @since 0.0.0
 * @category printing
 */
export const type = (node: Ast.Type): Doc.Doc =>
  Match.valueTags(node, {
    IdentifierType: (t) => Doc.concat(Doc.text(P.isString(t.name) ? t.name : t.name.text), genericArguments(t)),
    MemberType: (t) => Doc.concat(type(t.baseType), Doc.text(`.${memberName(t.name)}`), genericArguments(t)),
    OptionalType: (t) => Doc.concat(postfixBase(t.wrappedType), Doc.text("?")),
    ImplicitlyUnwrappedOptionalType: (t) => Doc.concat(postfixBase(t.wrappedType), Doc.text("!")),
    ArrayType: (t) => Doc.concat(Doc.text("["), type(t.element), Doc.text("]")),
    DictionaryType: (t) => Doc.concat(Doc.text("["), type(t.key), Doc.text(": "), type(t.value), Doc.text("]")),
    TupleType: (t) => list("(", Arr.map(t.elements, tupleTypeElement), ")"),
    FunctionType: (t) =>
      Doc.group(
        Doc.concat(
          list("(", Arr.map(t.parameters, tupleTypeElement), ")"),
          t.effectSpecifiers === undefined ? Doc.empty : effectSpecifiers(t.effectSpecifiers),
          Doc.text(" -> "),
          type(t.returnType)
        )
      ),
    CompositionType: (t) => Doc.join(Arr.map(t.elements, type), Doc.text(" & ")),
    SomeOrAnyType: (t) => Doc.concat(Doc.text(`${t.specifier} `), type(t.constraint)),
    MetatypeType: (t) => Doc.concat(postfixBase(t.baseType), Doc.text(`.${t.metatypeSpecifier}`)),
    AttributedType: (t) =>
      Doc.concat(
        ...Arr.map(t.specifiers ?? [], (specifier) => Doc.text(`${specifier} `)),
        ...Arr.map(t.attributes ?? [], (attr) => Doc.concat(attribute(attr), Doc.text(" "))),
        type(t.baseType)
      ),
    PackExpansionType: (t) => Doc.concat(Doc.text("repeat "), type(t.repetitionPattern)),
    PackElementType: (t) => Doc.concat(Doc.text("each "), type(t.pack))
  })

/**
 * Prints `<T, U: Hashable>`.
 *
 * @since 0.0.0
 * @category printing
 */
export const genericParameterClause = (node: Ast.GenericParameterClause): Doc.Doc =>
  list(
    "<",
    Arr.map(node.parameters, (param) =>
      Doc.concat(
        Doc.text(`${param.each === true ? "each " : ""}${param.name.text}`),
        param.inheritedType === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(param.inheritedType))
      )
    ),
    ">"
  )

/**
 * Prints `where T: Equatable, T.Element == Int`, with a leading space so it
 * can follow a declaration's signature. Breaks before `where` and between
 * requirements when it doesn't fit.
 *
 * @since 0.0.0
 * @category printing
 */
export const genericWhereClause = (node: Ast.GenericWhereClause): Doc.Doc =>
  Doc.group(
    Doc.indent(
      Doc.concat(
        Doc.line,
        Doc.text("where "),
        Doc.align(
          Doc.join(
            Arr.map(node.requirements, (req) =>
              Doc.concat(
                type(req.leftType),
                Doc.text(P.isTagged(req, "SameTypeRequirement") ? " == " : ": "),
                type(req.rightType)
              )
            ),
            Doc.concat(Doc.text(","), Doc.line)
          )
        )
      )
    )
  )

// Whether a block comment's text can sit between `/*` and `*/`: Swift nests
// block comments, so every `/*` in it needs a matching `*/` after it.
const isBalanced = (text: string): boolean => {
  const depth = Arr.reduce(Arr.fromIterable(text.matchAll(/\/\*|\*\//g)), 0, (d, match) =>
    d < 0 ? d : match[0] === "/*" ? d + 1 : d - 1
  )
  return depth === 0
}

const prefixed = (prefix: string, comment: Trivia.Comment): Doc.Doc =>
  Doc.join(
    Arr.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? prefix : `${prefix} ${line}`)),
    Doc.hardline
  )

/**
 * Prints a comment: `//` for a line comment, `///` for each line of a doc
 * comment, and `/* *\/` for a block comment. A block comment whose text would
 * end the comment early or leave it open prints as `//` lines instead.
 *
 * @since 0.0.0
 * @category printing
 */
export const comment = (node: Trivia.Comment): Doc.Doc =>
  Match.valueTags(node, {
    LineComment: (c) => prefixed("//", c),
    DocComment: (c) => prefixed("///", c),
    BlockComment: (c) =>
      isBalanced(c.text)
        ? Doc.concat(Doc.text("/* "), Doc.join(Arr.map(Trivia.lines(c), Doc.text), Doc.hardline), Doc.text(" */"))
        : prefixed("//", c)
  })

const isInline = (c: Trivia.Comment): boolean => P.isTagged(c, "BlockComment") && isBalanced(c.text)

/**
 * Prints `doc`, the printed `node`, with the node's comments: each leading comment on the lines
 * before it, trailing ones after it on its last line. Trailing comments wait
 * for the end of the line unless they are all block comments, since a `//`
 * comment would swallow whatever follows it.
 *
 * @since 0.0.0
 * @category printing
 */
export const withTrivia = (node: { readonly trivia?: Trivia.Trivia }, doc: Doc.Doc): Doc.Doc => {
  const trivia = node.trivia
  if (trivia === undefined) {
    return doc
  }
  const leading = Arr.map(trivia.leading, (c) => Doc.concat(comment(c), Doc.hardline))
  const trailing = Doc.concat(...Arr.map(trivia.trailing, (c) => Doc.concat(Doc.text(" "), comment(c))))
  return Doc.concat(
    ...leading,
    doc,
    Arr.every(trivia.trailing, isInline) ? trailing : Doc.concat(Doc.lineSuffix(trailing), Doc.breakParent)
  )
}
