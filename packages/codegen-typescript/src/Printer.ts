/**
 * Prints TypeScript syntax trees to a `Doc`, which `Printer.print` from the
 * core package lays out. Every node prints: anything invalid was refused when
 * the node was made, and parentheses go in wherever the grammar needs them.
 * Layout follows Prettier's TypeScript style.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"
import type * as Ast from "./Ast.ts"
import * as Identifier from "./Identifier.ts"
import * as Literal from "./Literal.ts"

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/**
 * A delimited, comma-separated list that stays on one line when it fits and
 * otherwise puts each item on its own line, with a trailing comma when
 * `trailingComma` allows one.
 */
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string, trailingComma = true): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(items)
    ? Doc.group(
        Doc.concat(
          Doc.text(open),
          Doc.indent(
            Doc.concat(
              Doc.softline,
              Doc.join(items, Doc.concat(Doc.text(","), Doc.line)),
              trailingComma ? Doc.ifBreak(Doc.text(",")) : Doc.empty
            )
          ),
          Doc.softline,
          Doc.text(close)
        )
      )
    : Doc.text(`${open}${close}`)

const parenthesized = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const entityName = (names: Ast.EntityName): Doc.Doc => Doc.join(Arr.map(names, Identifier.print), Doc.text("."))

/**
 * Prints a property name: an identifier, a quoted or numeric name, or a
 * private name.
 *
 * @since 0.0.0
 * @category names
 */
export const propertyName = (node: Ast.PropertyName): Doc.Doc =>
  Schema.is(Literal.StringLiteral)(node) || Schema.is(Literal.NumericLiteral)(node)
    ? Literal.print(node)
    : Identifier.print(node)

// ---------------------------------------------------------------------------
// Type parameters and parameters
// ---------------------------------------------------------------------------

const typeParameterModifiers: ReadonlyArray<Ast.TypeParameterModifier> = ["const", "in", "out"]

/**
 * @since 0.0.0
 * @category type parameters
 */
export const typeParameter = (node: Ast.TypeParameter): Doc.Doc =>
  Doc.concat(
    ...Arr.map(
      Arr.filter(typeParameterModifiers, (modifier) => node.modifiers.includes(modifier)),
      (modifier) => Doc.text(`${modifier} `)
    ),
    Identifier.print(node.name),
    node.constraint === undefined ? Doc.empty : Doc.concat(Doc.text(" extends "), type(node.constraint)),
    node.default === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), type(node.default))
  )

/**
 * Prints a type parameter list, `<T, U extends T>`, or nothing when there
 * are none.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const typeParameters = (nodes: ReadonlyArray<Ast.TypeParameter>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes) ? list("<", Arr.map(nodes, typeParameter), ">", false) : Doc.empty

const typeArguments = (nodes: ReadonlyArray<Ast.Type>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(nodes) ? list("<", Arr.map(nodes, type), ">", false) : Doc.empty

const typeAnnotation = (node: { readonly type?: Ast.Type | Ast.TypePredicate }): Doc.Doc =>
  node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), returnType(node.type))

/**
 * @since 0.0.0
 * @category parameters
 */
export const parameter = (node: Ast.Parameter): Doc.Doc =>
  Doc.concat(
    node.isRest ? Doc.text("...") : Doc.empty,
    P.isString(node.name) ? Doc.text(node.name) : Identifier.print(node.name),
    node.isOptional ? Doc.text("?") : Doc.empty,
    typeAnnotation(node)
  )

// A rest parameter can't be followed by a comma.
const parameters = (nodes: ReadonlyArray<Ast.Parameter>): Doc.Doc =>
  list(
    "(",
    Arr.map(nodes, parameter),
    ")",
    Arr.match(nodes, { onEmpty: () => true, onNonEmpty: (all) => !Arr.lastNonEmpty(all).isRest })
  )

const signature = (node: {
  readonly typeParameters: ReadonlyArray<Ast.TypeParameter>
  readonly parameters: ReadonlyArray<Ast.Parameter>
}): Doc.Doc => Doc.concat(typeParameters(node.typeParameters), parameters(node.parameters))

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// How tightly each type binds, loosest first. A type in a slot that needs a
// tighter level is parenthesised.
const Level = {
  function: 0,
  union: 1,
  intersection: 2,
  operator: 3,
  postfix: 4,
  primary: 5
} as const

type Level = (typeof Level)[keyof typeof Level]

const level = (node: Ast.Type): Level =>
  Match.valueTags(node, {
    FunctionType: () => Level.function,
    ConstructorType: () => Level.function,
    ConditionalType: () => Level.function,
    UnionType: () => Level.union,
    IntersectionType: () => Level.intersection,
    TypeOperator: () => Level.operator,
    InferType: () => Level.operator,
    ArrayType: () => Level.postfix,
    IndexedAccessType: () => Level.postfix,
    OptionalType: () => Level.postfix,
    KeywordType: () => Level.primary,
    ThisType: () => Level.primary,
    TypeReference: () => Level.primary,
    LiteralType: () => Level.primary,
    TemplateLiteralType: () => Level.primary,
    TupleType: () => Level.primary,
    NamedTupleMember: () => Level.primary,
    RestType: () => Level.primary,
    TypeLiteral: () => Level.primary,
    TypeQuery: () => Level.primary,
    MappedType: () => Level.primary,
    ImportType: () => Level.primary
  })

const at = (minimum: Level, node: Ast.Type): Doc.Doc => (level(node) < minimum ? parenthesized(type(node)) : type(node))

// `T extends U ? …` can't hold a conditional type in `U` unparenthesised,
// nor a function type returning one, nor `infer X extends Y`, whose
// constraint would read as the start of a nested conditional.
const isAmbiguousExtends = (node: Ast.Type): boolean =>
  Match.valueTags(node, {
    ConditionalType: () => true,
    InferType: (infer) => infer.constraint !== undefined,
    FunctionType: (fn) => !P.isTagged(fn.type, "TypePredicate") && isAmbiguousExtends(fn.type),
    ConstructorType: (ctor) => isAmbiguousExtends(ctor.type),
    UnionType: () => false,
    IntersectionType: () => false,
    TypeOperator: () => false,
    ArrayType: () => false,
    IndexedAccessType: () => false,
    OptionalType: () => false,
    KeywordType: () => false,
    ThisType: () => false,
    TypeReference: () => false,
    LiteralType: () => false,
    TemplateLiteralType: () => false,
    TupleType: () => false,
    NamedTupleMember: () => false,
    RestType: () => false,
    TypeLiteral: () => false,
    TypeQuery: () => false,
    MappedType: () => false,
    ImportType: () => false
  })

// A union or intersection breaks before each operator, Prettier style, with
// a leading operator on the first line once it breaks.
const constituents = (operator: string, types: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.group(
    Doc.indent(
      Doc.concat(
        Doc.softline,
        Doc.ifBreak(Doc.text(`${operator} `)),
        Doc.join(types, Doc.concat(Doc.line, Doc.text(`${operator} `)))
      )
    )
  )

const tupleElement = (node: Ast.Type): Doc.Doc =>
  P.isTagged(node, "NamedTupleMember")
    ? Doc.concat(
        node.isRest ? Doc.text("...") : Doc.empty,
        Identifier.print(node.name),
        node.isOptional ? Doc.text("?") : Doc.empty,
        Doc.text(": "),
        type(node.type)
      )
    : type(node)

// A rest element can't be followed by a comma.
const tupleType = (node: Ast.TupleType): Doc.Doc =>
  list(
    "[",
    Arr.map(node.elements, tupleElement),
    "]",
    Arr.match(node.elements, {
      onEmpty: () => true,
      onNonEmpty: (all) => {
        const last = Arr.lastNonEmpty(all)
        return !P.isTagged(last, "RestType") && !(P.isTagged(last, "NamedTupleMember") && last.isRest)
      }
    })
  )

const functionType = (node: Ast.FunctionType): Doc.Doc =>
  Doc.concat(signature(node), Doc.text(" => "), returnType(node.type))

const constructorType = (node: Ast.ConstructorType): Doc.Doc =>
  Doc.concat(Doc.text(node.isAbstract ? "abstract new " : "new "), signature(node), Doc.text(" => "), type(node.type))

const conditionalType = (node: Ast.ConditionalType): Doc.Doc =>
  Doc.group(
    Doc.concat(
      at(Level.union, node.checkType),
      Doc.text(" extends "),
      isAmbiguousExtends(node.extendsType) ? parenthesized(type(node.extendsType)) : type(node.extendsType),
      Doc.indent(
        Doc.concat(Doc.line, Doc.text("? "), type(node.trueType), Doc.line, Doc.text(": "), type(node.falseType))
      )
    )
  )

const optionalMark = (isOptional: boolean): Doc.Doc => (isOptional ? Doc.text("?") : Doc.empty)

/**
 * Prints a member of an object type or interface, without the `;` that
 * separates members.
 *
 * @since 0.0.0
 * @category type members
 */
export const typeElement = (node: Ast.TypeElement): Doc.Doc =>
  Match.valueTags(node, {
    PropertySignature: (property) =>
      Doc.concat(
        property.isReadonly ? Doc.text("readonly ") : Doc.empty,
        propertyName(property.name),
        optionalMark(property.isOptional),
        typeAnnotation(property)
      ),
    MethodSignature: (method) =>
      Doc.concat(propertyName(method.name), optionalMark(method.isOptional), signature(method), typeAnnotation(method)),
    CallSignature: (call) => Doc.concat(signature(call), typeAnnotation(call)),
    ConstructSignature: (construct) => Doc.concat(Doc.text("new "), signature(construct), typeAnnotation(construct)),
    IndexSignature: (index) =>
      Doc.concat(
        index.isReadonly ? Doc.text("readonly ") : Doc.empty,
        Doc.text("["),
        Identifier.print(index.name),
        Doc.text(": "),
        type(index.keyType),
        Doc.text("]"),
        typeAnnotation(index)
      ),
    GetAccessorSignature: (getter) =>
      Doc.concat(Doc.text("get "), propertyName(getter.name), Doc.text("()"), typeAnnotation(getter)),
    SetAccessorSignature: (setter) =>
      Doc.concat(Doc.text("set "), propertyName(setter.name), parenthesized(parameter(setter.parameter)))
  })

/**
 * Prints the members of an object type or interface body between braces,
 * `{ a: string; b: number }` on one line when it fits and one member per
 * line otherwise.
 *
 * @since 0.0.0
 * @category type members
 */
export const typeMembers = (members: ReadonlyArray<Ast.TypeElement>): Doc.Doc =>
  objectBody(Arr.map(members, typeElement))

const objectBody = (members: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(members)
    ? Doc.group(
        Doc.concat(
          Doc.text("{"),
          Doc.indent(
            Doc.concat(Doc.line, Doc.join(members, Doc.concat(Doc.text(";"), Doc.line)), Doc.ifBreak(Doc.text(";")))
          ),
          Doc.line,
          Doc.text("}")
        )
      )
    : Doc.text("{}")

const mappedModifier = (modifier: Ast.MappedModifier, text: string): string =>
  ({ none: "", add: text, plus: `+${text}`, minus: `-${text}` })[modifier]

const mappedType = (node: Ast.MappedType): Doc.Doc => {
  const readonly = mappedModifier(node.readonly, "readonly")
  return objectBody([
    Doc.concat(
      Doc.text(readonly === "" ? "[" : `${readonly} [`),
      Identifier.print(node.name),
      Doc.text(" in "),
      type(node.constraint),
      node.nameType === undefined ? Doc.empty : Doc.concat(Doc.text(" as "), type(node.nameType)),
      Doc.text(`]${mappedModifier(node.optional, "?")}`),
      typeAnnotation(node)
    )
  ])
}

const templateLiteralType = (node: Ast.TemplateLiteralType): Doc.Doc =>
  Doc.concat(
    Doc.text(`\`${Literal.templateText(node.head)}`),
    ...Arr.map(node.spans, (span) =>
      Doc.concat(Doc.text("${"), type(span.type), Doc.text(`}${Literal.templateText(span.text)}`))
    ),
    Doc.text("`")
  )

const importType = (node: Ast.ImportType): Doc.Doc =>
  Doc.concat(
    Doc.text(node.isTypeOf ? "typeof import(" : "import("),
    Literal.print(Literal.string(node.argument)),
    Doc.text(")"),
    ...Arr.map(node.qualifier, (name) => Doc.concat(Doc.text("."), Identifier.print(name))),
    typeArguments(node.typeArguments)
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
    KeywordType: (keyword) => Doc.text(keyword.keyword),
    ThisType: () => Doc.text("this"),
    TypeReference: (reference) => Doc.concat(entityName(reference.typeName), typeArguments(reference.typeArguments)),
    LiteralType: (literal) => Literal.print(literal.literal),
    TemplateLiteralType: templateLiteralType,
    ArrayType: (array) => Doc.concat(at(Level.postfix, array.elementType), Doc.text("[]")),
    TupleType: tupleType,
    NamedTupleMember: tupleElement,
    OptionalType: (optional) => Doc.concat(at(Level.postfix, optional.type), Doc.text("?")),
    RestType: (rest) => Doc.concat(Doc.text("..."), type(rest.type)),
    // Prettier parenthesises an intersection in a union, for readability.
    UnionType: (union) =>
      constituents(
        "|",
        Arr.map(union.types, (member) =>
          P.isTagged(member, "IntersectionType") ? parenthesized(type(member)) : at(Level.union, member)
        )
      ),
    IntersectionType: (intersection) =>
      constituents(
        "&",
        Arr.map(intersection.types, (member) => at(Level.intersection, member))
      ),
    FunctionType: functionType,
    ConstructorType: constructorType,
    TypeLiteral: (literal) => typeMembers(literal.members),
    TypeQuery: (query) =>
      Doc.concat(Doc.text("typeof "), entityName(query.exprName), typeArguments(query.typeArguments)),
    TypeOperator: (operator) => Doc.concat(Doc.text(`${operator.operator} `), at(Level.operator, operator.type)),
    IndexedAccessType: (access) =>
      Doc.concat(at(Level.postfix, access.objectType), Doc.text("["), type(access.indexType), Doc.text("]")),
    ConditionalType: conditionalType,
    InferType: (infer) =>
      Doc.concat(
        Doc.text("infer "),
        Identifier.print(infer.name),
        infer.constraint === undefined
          ? Doc.empty
          : Doc.concat(Doc.text(" extends "), at(Level.union, infer.constraint))
      ),
    MappedType: mappedType,
    ImportType: importType
  })

/**
 * Prints a return type: a type, or a type predicate (`x is T`,
 * `asserts x`).
 *
 * @since 0.0.0
 * @category types
 */
export const returnType = (node: Ast.Type | Ast.TypePredicate): Doc.Doc =>
  P.isTagged(node, "TypePredicate")
    ? Doc.concat(
        node.asserts ? Doc.text("asserts ") : Doc.empty,
        P.isString(node.parameterName) ? Doc.text(node.parameterName) : Identifier.print(node.parameterName),
        node.type === undefined ? Doc.empty : Doc.concat(Doc.text(" is "), type(node.type))
      )
    : type(node)
