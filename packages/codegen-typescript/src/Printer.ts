/**
 * Prints TypeScript syntax trees to a `Doc`, which `Printer.print` from the
 * core package lays out. Every node prints: anything invalid was refused when
 * the node was made, and parentheses go in wherever the grammar needs them.
 * Layout follows Prettier's TypeScript style.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Ast from "./Ast.ts"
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
    : P.isTagged(node, "ComputedPropertyName")
      ? Doc.concat(Doc.text("["), operand(node.expression, assignmentLevel, "right"), Doc.text("]"))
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
    P.isString(node.name) ? Doc.text(node.name) : bindingName(node.name),
    node.isOptional ? Doc.text("?") : Doc.empty,
    typeAnnotation(node),
    initializer(node)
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

const typeLevel = (node: Ast.Type): Level =>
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

const at = (minimum: Level, node: Ast.Type): Doc.Doc =>
  typeLevel(node) < minimum ? parenthesized(type(node)) : type(node)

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

// ---------------------------------------------------------------------------
// Binding patterns
// ---------------------------------------------------------------------------

const initializer = (node: { readonly initializer?: Ast.Expression }): Doc.Doc =>
  node.initializer === undefined
    ? Doc.empty
    : Doc.concat(Doc.text(" = "), operand(node.initializer, assignmentLevel, "right"))

const bindingElement = (node: Ast.BindingElement): Doc.Doc =>
  Doc.concat(
    node.isRest ? Doc.text("...") : Doc.empty,
    node.propertyName === undefined ? Doc.empty : Doc.concat(propertyName(node.propertyName), Doc.text(": ")),
    bindingName(node.name),
    initializer(node)
  )

// A comma after a rest element is a syntax error.
const endsWithRest = (elements: ReadonlyArray<Ast.BindingElement | Ast.OmittedExpression>): boolean =>
  Arr.match(elements, {
    onEmpty: () => false,
    onNonEmpty: (all) => {
      const last = Arr.lastNonEmpty(all)
      return P.isTagged(last, "BindingElement") && last.isRest
    }
  })

// A hole at the end of an array needs its own comma: `[a, ,]` has two
// elements, `[a, ]` only one.
const endsWithHole = (elements: ReadonlyArray<{ readonly _tag: string }>): boolean =>
  Arr.match(elements, {
    onEmpty: () => false,
    onNonEmpty: (all) => P.isTagged(Arr.lastNonEmpty(all), "OmittedExpression")
  })

const arrayElements = (docs: ReadonlyArray<Doc.Doc>, trailingComma: boolean, hole: boolean): Doc.Doc =>
  hole
    ? Doc.group(
        Doc.concat(
          Doc.text("["),
          Doc.indent(Doc.concat(Doc.softline, Doc.join(docs, Doc.concat(Doc.text(","), Doc.line)), Doc.text(","))),
          Doc.softline,
          Doc.text("]")
        )
      )
    : list("[", docs, "]", trailingComma)

/**
 * A comma-separated list in braces with spaces inside, `{ a, b }`, one item
 * per line when it doesn't fit.
 */
const braced = (items: ReadonlyArray<Doc.Doc>, trailingComma: boolean): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(items)
    ? Doc.group(
        Doc.concat(
          Doc.text("{"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.join(items, Doc.concat(Doc.text(","), Doc.line)),
              trailingComma ? Doc.ifBreak(Doc.text(",")) : Doc.empty
            )
          ),
          Doc.line,
          Doc.text("}")
        )
      )
    : Doc.text("{}")

/**
 * Prints a binding: a name, or an object or array destructuring pattern.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export const bindingName = (node: Ast.BindingName): Doc.Doc =>
  P.isTagged(node, "ObjectBindingPattern")
    ? braced(Arr.map(node.elements, bindingElement), !endsWithRest(node.elements))
    : P.isTagged(node, "ArrayBindingPattern")
      ? arrayElements(
          Arr.map(node.elements, (element) =>
            P.isTagged(element, "OmittedExpression") ? Doc.empty : bindingElement(element)
          ),
          !endsWithRest(node.elements),
          endsWithHole(node.elements)
        )
      : Identifier.print(node)

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

// Binding strength, tightest last, from the ECMAScript grammar. `??` shares
// `||`'s level, and the printer keeps the two from mixing unparenthesised.
const commaLevel = Precedence.make(1, "left")
const assignmentLevel = Precedence.make(2, "right")
const conditionalLevel = Precedence.make(3, "right")
const relationalLevel = Precedence.make(10, "left")
const exponentLevel = Precedence.make(14, "right")
const unaryLevel = Precedence.make(15, "right")
const postfixLevel = Precedence.make(16, "left")
const memberLevel = Precedence.make(17, "left")
const primaryLevel = Precedence.make(18, "left")

const binaryLevels: Record<Ast.BinaryOperator, Precedence.Operator> = {
  ",": commaLevel,
  "=": assignmentLevel,
  "+=": assignmentLevel,
  "-=": assignmentLevel,
  "*=": assignmentLevel,
  "/=": assignmentLevel,
  "%=": assignmentLevel,
  "**=": assignmentLevel,
  "<<=": assignmentLevel,
  ">>=": assignmentLevel,
  ">>>=": assignmentLevel,
  "&=": assignmentLevel,
  "^=": assignmentLevel,
  "|=": assignmentLevel,
  "&&=": assignmentLevel,
  "||=": assignmentLevel,
  "??=": assignmentLevel,
  "??": Precedence.make(4, "left"),
  "||": Precedence.make(4, "left"),
  "&&": Precedence.make(5, "left"),
  "|": Precedence.make(6, "left"),
  "^": Precedence.make(7, "left"),
  "&": Precedence.make(8, "left"),
  "==": Precedence.make(9, "left"),
  "!=": Precedence.make(9, "left"),
  "===": Precedence.make(9, "left"),
  "!==": Precedence.make(9, "left"),
  "<": relationalLevel,
  ">": relationalLevel,
  "<=": relationalLevel,
  ">=": relationalLevel,
  instanceof: relationalLevel,
  in: relationalLevel,
  "<<": Precedence.make(11, "left"),
  ">>": Precedence.make(11, "left"),
  ">>>": Precedence.make(11, "left"),
  "+": Precedence.make(12, "left"),
  "-": Precedence.make(12, "left"),
  "*": Precedence.make(13, "left"),
  "/": Precedence.make(13, "left"),
  "%": Precedence.make(13, "left"),
  "**": exponentLevel
}

const literalLevel = (node: Literal.Literal): Precedence.Operator =>
  Literal.isNegative(node) ? unaryLevel : primaryLevel

const expressionLevel = (node: Ast.Expression): Precedence.Operator =>
  Match.valueTags(node, {
    StringLiteral: literalLevel,
    NumericLiteral: literalLevel,
    BigIntLiteral: literalLevel,
    BooleanLiteral: literalLevel,
    NullLiteral: literalLevel,
    RegularExpressionLiteral: literalLevel,
    IdentifierReference: () => primaryLevel,
    PrivateIdentifier: () => primaryLevel,
    ThisExpression: () => primaryLevel,
    SuperExpression: () => primaryLevel,
    TemplateExpression: () => primaryLevel,
    ArrayLiteralExpression: () => primaryLevel,
    ObjectLiteralExpression: () => primaryLevel,
    FunctionExpression: () => primaryLevel,
    MetaProperty: () => primaryLevel,
    ImportCall: () => memberLevel,
    TaggedTemplateExpression: () => memberLevel,
    PropertyAccessExpression: () => memberLevel,
    ElementAccessExpression: () => memberLevel,
    CallExpression: () => memberLevel,
    NewExpression: () => memberLevel,
    NonNullExpression: () => memberLevel,
    ExpressionWithTypeArguments: () => memberLevel,
    PostfixUnaryExpression: () => postfixLevel,
    PrefixUnaryExpression: () => unaryLevel,
    TypeOfExpression: () => unaryLevel,
    VoidExpression: () => unaryLevel,
    DeleteExpression: () => unaryLevel,
    AwaitExpression: () => unaryLevel,
    AsExpression: () => relationalLevel,
    SatisfiesExpression: () => relationalLevel,
    BinaryExpression: (binary) => binaryLevels[binary.operator],
    ConditionalExpression: () => conditionalLevel,
    ArrowFunction: () => assignmentLevel,
    YieldExpression: () => assignmentLevel
  })

const isCoalesce = (node: Ast.Expression): boolean => P.isTagged(node, "BinaryExpression") && node.operator === "??"
const isLogical = (node: Ast.Expression): boolean =>
  P.isTagged(node, "BinaryExpression") && (node.operator === "||" || node.operator === "&&")

// `??` can't be mixed with `||` or `&&` without parentheses, and `**` can't
// take a unary operand on its left.
const mustParenthesize = (parent: Ast.BinaryExpression, child: Ast.Expression, side: Precedence.Side): boolean =>
  (parent.operator === "??" && isLogical(child)) ||
  ((parent.operator === "||" || parent.operator === "&&") && isCoalesce(child)) ||
  (parent.operator === "**" && side === "left" && expressionLevel(child).precedence === unaryLevel.precedence) ||
  // `x as T | y` would read `T | y` as a union type, and `T <` as type arguments.
  (side === "left" && /^[|&<]/.test(parent.operator) && !/^(\|\||&&)/.test(parent.operator) && endsWithType(child))

/**
 * Prints `node` where its parent binds as `parent` on `side`, in
 * parentheses if it binds more loosely.
 */
const operand = (node: Ast.Expression, parent: Precedence.Operator, side: Precedence.Side): Doc.Doc =>
  Precedence.needsParens(parent, expressionLevel(node), side) ? parenthesized(expression(node)) : expression(node)

// The leftmost part of an expression, which decides how a statement or
// arrow body starting with it parses.
const leftmost = (node: Ast.Expression): Ast.Expression =>
  Match.value(node).pipe(
    Match.tagsExhaustive({
      BinaryExpression: (binary) =>
        mustParenthesize(binary, binary.left, "left") ||
        Precedence.needsParens(binaryLevels[binary.operator], expressionLevel(binary.left), "left")
          ? node
          : leftmost(binary.left),
      CallExpression: (call) => leftmostOf(node, call.expression),
      PropertyAccessExpression: (access) => leftmostOf(node, access.expression),
      ElementAccessExpression: (access) => leftmostOf(node, access.expression),
      NonNullExpression: (nonNull) => leftmostOf(node, nonNull.expression),
      ExpressionWithTypeArguments: (instantiation) => leftmostOf(node, instantiation.expression),
      TaggedTemplateExpression: (tagged) => leftmostOf(node, tagged.tag),
      PostfixUnaryExpression: (postfix) => leftmostOf(node, postfix.operand),
      ConditionalExpression: (conditional) => leftmostOf(node, conditional.condition),
      AsExpression: (as) => leftmostOf(node, as.expression),
      SatisfiesExpression: (satisfies) => leftmostOf(node, satisfies.expression),
      StringLiteral: () => node,
      NumericLiteral: () => node,
      BigIntLiteral: () => node,
      BooleanLiteral: () => node,
      NullLiteral: () => node,
      RegularExpressionLiteral: () => node,
      IdentifierReference: () => node,
      PrivateIdentifier: () => node,
      ThisExpression: () => node,
      SuperExpression: () => node,
      TemplateExpression: () => node,
      ArrayLiteralExpression: () => node,
      ObjectLiteralExpression: () => node,
      FunctionExpression: () => node,
      MetaProperty: () => node,
      ImportCall: () => node,
      NewExpression: () => node,
      PrefixUnaryExpression: () => node,
      TypeOfExpression: () => node,
      VoidExpression: () => node,
      DeleteExpression: () => node,
      AwaitExpression: () => node,
      ArrowFunction: () => node,
      YieldExpression: () => node
    })
  )

// A child printed in parentheses starts with `(`, so it is the leftmost part.
const leftmostOf = (node: Ast.Expression, child: Ast.Expression): Ast.Expression =>
  expressionLevel(child).precedence < expressionLevel(node).precedence ? node : leftmost(child)

// A statement starting with `{`, `function` or `class` would be a block or a
// declaration, and an arrow body starting with `{` a block.
const startsLikeStatement = (node: Ast.Expression): boolean => {
  const first = leftmost(node)
  return P.isTagged(first, "ObjectLiteralExpression") || P.isTagged(first, "FunctionExpression")
}

const hasOptionalChain = (node: Ast.Expression): boolean =>
  P.isTagged(node, "PropertyAccessExpression") ||
  P.isTagged(node, "ElementAccessExpression") ||
  P.isTagged(node, "CallExpression")
    ? node.isOptional || hasOptionalChain(node.expression)
    : P.isTagged(node, "NonNullExpression")
      ? hasOptionalChain(node.expression)
      : false

const hasCall = (node: Ast.Expression): boolean =>
  P.isTagged(node, "CallExpression") || P.isTagged(node, "ImportCall")
    ? true
    : P.isTagged(node, "PropertyAccessExpression") ||
        P.isTagged(node, "ElementAccessExpression") ||
        P.isTagged(node, "NonNullExpression") ||
        P.isTagged(node, "ExpressionWithTypeArguments")
      ? hasCall(node.expression)
      : P.isTagged(node, "TaggedTemplateExpression") && hasCall(node.tag)

// `1.toString()` reads the dot as a decimal point.
const isBareInteger = (node: Ast.Expression): boolean =>
  P.isTagged(node, "NumericLiteral") && node.radix === "decimal" && /^\d+$/.test(String(node.value))

/** The object of a member access or call: a member expression, in parentheses otherwise. */
const memberObject = (node: Ast.Expression): Doc.Doc =>
  isBareInteger(node) ? parenthesized(expression(node)) : operand(node, memberLevel, "left")

// A `new` callee can't contain a call (it would take the arguments) or an
// optional chain; a tag can't contain an optional chain.
const newCallee = (node: Ast.Expression): Doc.Doc =>
  hasCall(node) || hasOptionalChain(node) ? parenthesized(expression(node)) : memberObject(node)

const tag = (node: Ast.Expression): Doc.Doc =>
  hasOptionalChain(node) ? parenthesized(expression(node)) : memberObject(node)

const templateLiteral = (node: Ast.TemplateExpression): Doc.Doc =>
  Doc.concat(
    Doc.text(`\`${Literal.templateText(node.head)}`),
    ...Arr.map(node.spans, (span) =>
      Doc.concat(Doc.text("${"), expression(span.expression), Doc.text(`}${Literal.templateText(span.text)}`))
    ),
    Doc.text("`")
  )

const spreadable = (node: Ast.Expression | Ast.SpreadElement): Doc.Doc =>
  P.isTagged(node, "SpreadElement")
    ? Doc.concat(Doc.text("..."), operand(node.expression, assignmentLevel, "right"))
    : operand(node, assignmentLevel, "right")

const isHuggable = (node: Ast.Expression | Ast.SpreadElement): boolean =>
  P.isTagged(node, "ArrowFunction") ||
  P.isTagged(node, "FunctionExpression") ||
  P.isTagged(node, "ObjectLiteralExpression") ||
  P.isTagged(node, "ArrayLiteralExpression")

// A last argument that is a function or a literal hugs the parentheses, as
// Prettier prints a callback: `f(a, (x) => {` rather than breaking every
// argument onto its own line.
const callArguments = (nodes: ReadonlyArray<Ast.Expression | Ast.SpreadElement>): Doc.Doc =>
  Arr.match(nodes, {
    onEmpty: () => Doc.text("()"),
    onNonEmpty: (all) => {
      const init = Arr.initNonEmpty(all)
      const last = Arr.lastNonEmpty(all)
      return isHuggable(last) && !Arr.some(init, isHuggable)
        ? Doc.concat(
            Doc.text("("),
            ...Arr.map(init, (argument) => Doc.concat(spreadable(argument), Doc.text(", "))),
            spreadable(last),
            Doc.text(")")
          )
        : list("(", Arr.map(all, spreadable), ")")
    }
  })

// The links of a member chain after its head: `.name`, `[index]`, `!` and
// argument lists, outermost last.
type Link = Ast.PropertyAccessExpression | Ast.ElementAccessExpression | Ast.CallExpression | Ast.NonNullExpression

const isLink = (node: Ast.Expression): node is Link =>
  P.isTagged(node, "PropertyAccessExpression") ||
  P.isTagged(node, "ElementAccessExpression") ||
  P.isTagged(node, "CallExpression") ||
  P.isTagged(node, "NonNullExpression")

interface MemberChain {
  readonly head: Ast.Expression
  readonly links: Arr.NonEmptyReadonlyArray<Link>
}

const chain = (node: Link): MemberChain => {
  const inner = node.expression
  if (isLink(inner) && !Precedence.needsParens(memberLevel, expressionLevel(inner), "left")) {
    const rest = chain(inner)
    return { head: rest.head, links: Arr.append(rest.links, node) }
  }
  return { head: inner, links: [node] }
}

const optionalDot = (node: { readonly isOptional: boolean }): string => (node.isOptional ? "?." : "")

const link = (node: Link): Doc.Doc =>
  Match.valueTags(node, {
    PropertyAccessExpression: (access) =>
      Doc.concat(Doc.text(access.isOptional ? "?." : "."), Identifier.print(access.name)),
    ElementAccessExpression: (access) =>
      Doc.concat(Doc.text(`${optionalDot(access)}[`), expression(access.argumentExpression), Doc.text("]")),
    CallExpression: (call) =>
      Doc.concat(Doc.text(optionalDot(call)), typeArguments(call.typeArguments), callArguments(call.arguments)),
    NonNullExpression: () => Doc.text("!")
  })

// Splits links into groups that each start at a `.name`, so a long chain
// breaks before each dot.
const linkGroups = (links: ReadonlyArray<Link>): ReadonlyArray<ReadonlyArray<Link>> =>
  Arr.reduce(links, Arr.empty<ReadonlyArray<Link>>(), (groups, next) =>
    P.isTagged(next, "PropertyAccessExpression") || !Arr.isReadonlyArrayNonEmpty(groups)
      ? [...groups, [next]]
      : [...Arr.initNonEmpty(groups), [...Arr.lastNonEmpty(groups), next]]
  )

// Prettier keeps a chain's first link on the head's line when the head is
// `this`, a name no wider than an indent, or a capitalised (factory) name.
const isShortOrFactory = (name: string): boolean => name.length <= 2 || /^[A-Z]|^[$_]+$/.test(name)

// A chain of three or more calls breaks before each `.` when it doesn't
// fit.
const memberChain = (node: Link): Doc.Doc => {
  const { head, links } = chain(node)
  const headDoc = memberObject(head)
  const calls = Arr.filter(links, (next) => P.isTagged(next, "CallExpression")).length
  if (calls < 3) {
    return Doc.concat(headDoc, ...Arr.map(links, link))
  }
  const groups = linkGroups(links)
  const keepFirst =
    P.isTagged(head, "ThisExpression") || (P.isTagged(head, "IdentifierReference") && isShortOrFactory(head.name.text))
  const [attached, rest] = keepFirst ? Arr.splitAt(groups, 1) : [[], groups]
  return Doc.group(
    Doc.concat(
      headDoc,
      ...Arr.map(Arr.flatten(attached), link),
      Doc.indent(Doc.concat(...Arr.map(rest, (group) => Doc.concat(Doc.softline, ...Arr.map(group, link)))))
    )
  )
}

// Same-level operands of a left-associative operator are flattened so a
// long chain breaks after each operator at one indentation.
interface BinaryChain {
  readonly first: Ast.Expression
  readonly rest: Arr.NonEmptyReadonlyArray<Ast.BinaryExpression>
}

const binaryChain = (node: Ast.BinaryExpression): BinaryChain => {
  const left = node.left
  if (
    P.isTagged(left, "BinaryExpression") &&
    binaryLevels[left.operator] === binaryLevels[node.operator] &&
    binaryLevels[node.operator].associativity === "left" &&
    !mustParenthesize(node, left, "left")
  ) {
    const inner = binaryChain(left)
    return { first: inner.first, rest: Arr.append(inner.rest, node) }
  }
  return { first: left, rest: [node] }
}

const binarySide = (parent: Ast.BinaryExpression, child: Ast.Expression, side: Precedence.Side): Doc.Doc =>
  mustParenthesize(parent, child, side)
    ? parenthesized(expression(child))
    : operand(child, binaryLevels[parent.operator], side)

const binaryExpression = (node: Ast.BinaryExpression): Doc.Doc => {
  const level = binaryLevels[node.operator]
  if (level === assignmentLevel) {
    return Doc.concat(
      binarySide(node, node.left, "left"),
      Doc.text(` ${node.operator} `),
      binarySide(node, node.right, "right")
    )
  }
  if (level === commaLevel) {
    return Doc.concat(binarySide(node, node.left, "left"), Doc.text(", "), binarySide(node, node.right, "right"))
  }
  const { first, rest } = binaryChain(node)
  const firstParent = Arr.headNonEmpty(rest)
  return Doc.group(
    Doc.concat(
      binarySide(firstParent, first, "left"),
      Doc.indent(
        Doc.concat(
          ...Arr.map(rest, (part) =>
            Doc.concat(Doc.text(` ${part.operator}`), Doc.line, binarySide(part, part.right, "right"))
          )
        )
      )
    )
  )
}

// Whether an expression ends with a type, as `x as T` does. A `?` after a
// type would read as an optional type, `T?`, and `|`, `&` or `<` would
// continue the type.
const endsWithType = (node: Ast.Expression): boolean =>
  Match.value(node).pipe(
    Match.tags({
      AsExpression: () => true,
      SatisfiesExpression: () => true,
      BinaryExpression: (binary) => endsWithType(binary.right),
      PrefixUnaryExpression: (prefix) => endsWithType(prefix.operand),
      TypeOfExpression: (operation) => endsWithType(operation.expression),
      VoidExpression: (operation) => endsWithType(operation.expression),
      DeleteExpression: (operation) => endsWithType(operation.expression),
      AwaitExpression: (operation) => endsWithType(operation.expression),
      YieldExpression: (operation) => operation.expression !== undefined && endsWithType(operation.expression),
      ConditionalExpression: (conditional) => endsWithType(conditional.whenFalse),
      ArrowFunction: (arrow) => !P.isTagged(arrow.body, "Block") && endsWithType(arrow.body)
    }),
    Match.orElse(() => false)
  )

const conditionalExpression = (node: Ast.ConditionalExpression): Doc.Doc =>
  Doc.group(
    Doc.concat(
      endsWithType(node.condition)
        ? parenthesized(expression(node.condition))
        : operand(node.condition, conditionalLevel, "left"),
      Doc.indent(
        Doc.concat(
          Doc.line,
          Doc.text("? "),
          operand(node.whenTrue, assignmentLevel, "right"),
          Doc.line,
          Doc.text(": "),
          operand(node.whenFalse, assignmentLevel, "right")
        )
      )
    )
  )

// In a `.tsx` file `<T>(x) => x` would read as an element, so a lone
// unconstrained type parameter gets a trailing comma, valid everywhere.
const arrowTypeParameters = (nodes: ReadonlyArray<Ast.TypeParameter>): Doc.Doc =>
  nodes.length === 1 && nodes[0]?.constraint === undefined
    ? Doc.concat(Doc.text("<"), typeParameter(nodes[0]), Doc.text(",>"))
    : typeParameters(nodes)

// Bodies that read well starting on the arrow's line.
const staysOnArrowLine = (node: Ast.Expression): boolean =>
  P.isTagged(node, "CallExpression") ||
  P.isTagged(node, "NewExpression") ||
  P.isTagged(node, "ObjectLiteralExpression") ||
  P.isTagged(node, "ArrayLiteralExpression") ||
  P.isTagged(node, "TemplateExpression") ||
  P.isTagged(node, "ArrowFunction")

const arrowBody = (node: Ast.Block | Ast.Expression): Doc.Doc => {
  if (P.isTagged(node, "Block")) {
    return Doc.concat(Doc.text(" "), block(node))
  }
  const body = startsLikeStatement(node) ? parenthesized(expression(node)) : operand(node, assignmentLevel, "right")
  return staysOnArrowLine(node) ? Doc.concat(Doc.text(" "), body) : Doc.group(Doc.indent(Doc.concat(Doc.line, body)))
}

const arrowFunction = (node: Ast.ArrowFunction): Doc.Doc =>
  Doc.concat(
    node.isAsync ? Doc.text("async ") : Doc.empty,
    arrowTypeParameters(node.typeParameters),
    parameters(node.parameters),
    typeAnnotation(node),
    Doc.text(" =>"),
    arrowBody(node.body)
  )

const functionExpression = (node: Ast.FunctionExpression): Doc.Doc =>
  Doc.concat(
    Doc.text(node.isAsync ? "async function" : "function"),
    Doc.text(node.isGenerator ? "*" : ""),
    node.name === undefined ? Doc.empty : Doc.concat(Doc.text(" "), Identifier.print(node.name)),
    node.name === undefined && !node.isGenerator ? Doc.text(" ") : Doc.empty,
    signature(node),
    typeAnnotation(node),
    Doc.text(" "),
    block(node.body)
  )

// TypeScript requires modifiers in this order.
const modifierOrder: ReadonlyArray<Ast.Modifier> = [
  "export",
  "default",
  "declare",
  "public",
  "protected",
  "private",
  "static",
  "abstract",
  "override",
  "readonly",
  "accessor",
  "async",
  "const"
]

/**
 * Prints modifiers, each followed by a space, in the order TypeScript
 * requires whatever order they come in.
 *
 * @since 0.0.0
 * @category declarations
 */
export const modifiers = (nodes: ReadonlyArray<Ast.Modifier>): Doc.Doc =>
  Doc.concat(
    ...Arr.map(
      Arr.filter(modifierOrder, (modifier) => nodes.includes(modifier)),
      (modifier) => Doc.text(`${modifier} `)
    )
  )

const body = (node: { readonly body?: Ast.Block }): Doc.Doc =>
  node.body === undefined ? Doc.empty : Doc.concat(Doc.text(" "), block(node.body))

/**
 * Prints a method, getter or setter, as in an object literal or class body,
 * without a separator after it.
 *
 * @since 0.0.0
 * @category object literals
 */
export const method = (
  node: Ast.MethodDeclaration | Ast.GetAccessorDeclaration | Ast.SetAccessorDeclaration
): Doc.Doc =>
  Match.valueTags(node, {
    MethodDeclaration: (declaration) =>
      Doc.concat(
        modifiers(declaration.modifiers),
        declaration.isGenerator ? Doc.text("*") : Doc.empty,
        propertyName(declaration.name),
        optionalMark(declaration.isOptional),
        signature(declaration),
        typeAnnotation(declaration),
        body(declaration)
      ),
    GetAccessorDeclaration: (getter) =>
      Doc.concat(
        modifiers(getter.modifiers),
        Doc.text("get "),
        propertyName(getter.name),
        Doc.text("()"),
        typeAnnotation(getter),
        body(getter)
      ),
    SetAccessorDeclaration: (setter) =>
      Doc.concat(
        modifiers(setter.modifiers),
        Doc.text("set "),
        propertyName(setter.name),
        parenthesized(parameter(setter.parameter)),
        body(setter)
      )
  })

const objectLiteralElement = (node: Ast.ObjectLiteralElement): Doc.Doc =>
  Match.valueTags(node, {
    PropertyAssignment: (property) =>
      Doc.concat(propertyName(property.name), Doc.text(": "), operand(property.initializer, assignmentLevel, "right")),
    ShorthandPropertyAssignment: (shorthand) => Identifier.print(shorthand.name),
    SpreadAssignment: (spread) => Doc.concat(Doc.text("..."), operand(spread.expression, assignmentLevel, "right")),
    MethodDeclaration: method,
    GetAccessorDeclaration: method,
    SetAccessorDeclaration: method
  })

const arrayLiteral = (node: Ast.ArrayLiteralExpression): Doc.Doc =>
  arrayElements(
    Arr.map(node.elements, (element) => (P.isTagged(element, "OmittedExpression") ? Doc.empty : spreadable(element))),
    true,
    endsWithHole(node.elements)
  )

const prefixOperand = (operator: string, node: Ast.Expression): Doc.Doc => {
  // `- -x` and `+ +x` would print as a decrement or increment.
  const first = leftmost(node)
  const clashes =
    (operator === "-" || operator === "+") &&
    ((P.isTagged(first, "PrefixUnaryExpression") && first.operator.startsWith(operator)) ||
      (operator === "-" && P.isTagged(first, "NumericLiteral") && Literal.isNegative(first)) ||
      (operator === "-" && P.isTagged(first, "BigIntLiteral") && Literal.isNegative(first)))
  return clashes ? parenthesized(expression(node)) : operand(node, unaryLevel, "right")
}

const keywordOperation = (keyword: string, node: Ast.Expression): Doc.Doc =>
  Doc.concat(Doc.text(`${keyword} `), operand(node, unaryLevel, "right"))

/**
 * Prints an expression, parenthesising a part wherever the grammar would
 * otherwise read it differently.
 *
 * @since 0.0.0
 * @category expressions
 */
export const expression = (node: Ast.Expression): Doc.Doc =>
  Match.valueTags(node, {
    StringLiteral: Literal.print,
    NumericLiteral: Literal.print,
    BigIntLiteral: Literal.print,
    BooleanLiteral: Literal.print,
    NullLiteral: Literal.print,
    RegularExpressionLiteral: Literal.print,
    IdentifierReference: (reference) => Identifier.print(reference.name),
    PrivateIdentifier: Identifier.print,
    ThisExpression: () => Doc.text("this"),
    SuperExpression: () => Doc.text("super"),
    TemplateExpression: templateLiteral,
    TaggedTemplateExpression: (tagged) =>
      Doc.concat(tag(tagged.tag), typeArguments(tagged.typeArguments), templateLiteral(tagged.template)),
    ArrayLiteralExpression: arrayLiteral,
    ObjectLiteralExpression: (object) => braced(Arr.map(object.properties, objectLiteralElement), true),
    PropertyAccessExpression: memberChain,
    ElementAccessExpression: memberChain,
    CallExpression: memberChain,
    NonNullExpression: memberChain,
    NewExpression: (construct) =>
      Doc.concat(
        Doc.text("new "),
        newCallee(construct.expression),
        typeArguments(construct.typeArguments),
        callArguments(construct.arguments)
      ),
    ImportCall: (call) =>
      Doc.concat(
        Doc.text("import"),
        callArguments(call.options === undefined ? [call.argument] : [call.argument, call.options])
      ),
    MetaProperty: (meta) => Doc.text(meta.property),
    ExpressionWithTypeArguments: (instantiation) =>
      Doc.concat(memberObject(instantiation.expression), typeArguments(instantiation.typeArguments)),
    FunctionExpression: functionExpression,
    ArrowFunction: arrowFunction,
    PrefixUnaryExpression: (prefix) =>
      Doc.concat(Doc.text(prefix.operator), prefixOperand(prefix.operator, prefix.operand)),
    PostfixUnaryExpression: (postfix) =>
      Doc.concat(operand(postfix.operand, memberLevel, "left"), Doc.text(postfix.operator)),
    TypeOfExpression: (typeOf) => keywordOperation("typeof", typeOf.expression),
    VoidExpression: (operation) => keywordOperation("void", operation.expression),
    DeleteExpression: (operation) => keywordOperation("delete", operation.expression),
    AwaitExpression: (operation) => keywordOperation("await", operation.expression),
    YieldExpression: (yielded) =>
      Doc.concat(
        Doc.text(yielded.isDelegate ? "yield*" : "yield"),
        yielded.expression === undefined
          ? Doc.empty
          : Doc.concat(Doc.text(" "), operand(yielded.expression, assignmentLevel, "right"))
      ),
    BinaryExpression: binaryExpression,
    ConditionalExpression: conditionalExpression,
    AsExpression: (as) =>
      Doc.concat(
        operand(as.expression, relationalLevel, "left"),
        Doc.text(" as "),
        P.isString(as.type) ? Doc.text(as.type) : type(as.type)
      ),
    SatisfiesExpression: (satisfies) =>
      Doc.concat(operand(satisfies.expression, relationalLevel, "left"), Doc.text(" satisfies "), type(satisfies.type))
  })

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

/**
 * Prints a block, `{}` when empty and otherwise one statement per line.
 *
 * @since 0.0.0
 * @category statements
 */
export const block = (node: Ast.Block): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(node.statements)
    ? Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(Arr.map(node.statements, statement), Doc.hardline))),
        Doc.hardline,
        Doc.text("}")
      )
    : Doc.text("{}")

// `for (x = a in b;;)` would read `in` as a for-in loop.
const hasIn = (node: Ast.Expression): boolean =>
  Match.value(node).pipe(
    Match.tags({
      BinaryExpression: (binary) => binary.operator === "in" || hasIn(binary.left) || hasIn(binary.right),
      ConditionalExpression: (conditional) =>
        hasIn(conditional.condition) || hasIn(conditional.whenTrue) || hasIn(conditional.whenFalse),
      PrefixUnaryExpression: (prefix) => hasIn(prefix.operand),
      TypeOfExpression: (operation) => hasIn(operation.expression),
      VoidExpression: (operation) => hasIn(operation.expression),
      DeleteExpression: (operation) => hasIn(operation.expression),
      AwaitExpression: (operation) => hasIn(operation.expression),
      AsExpression: (as) => hasIn(as.expression),
      SatisfiesExpression: (satisfies) => hasIn(satisfies.expression)
    }),
    Match.orElse(() => false)
  )

const withoutIn = (node: Ast.Expression, print: (node: Ast.Expression) => Doc.Doc): Doc.Doc =>
  hasIn(node) ? parenthesized(expression(node)) : print(node)

const variableDeclaration = (node: Ast.VariableDeclaration, inFor: boolean): Doc.Doc =>
  Doc.concat(
    bindingName(node.name),
    node.isDefinite ? Doc.text("!") : Doc.empty,
    typeAnnotation(node),
    node.initializer === undefined
      ? Doc.empty
      : Doc.concat(
          Doc.text(" = "),
          inFor
            ? withoutIn(node.initializer, (init) => operand(init, assignmentLevel, "right"))
            : operand(node.initializer, assignmentLevel, "right")
        )
  )

// Prettier puts each of several declarators on its own line once any has an
// initializer, except in a `for` loop's head.
const variableDeclarationList = (node: Ast.VariableDeclarationList, inFor = false): Doc.Doc => {
  const [first, ...rest] = Arr.map(node.declarations, (declaration) => variableDeclaration(declaration, inFor))
  const shouldBreak =
    !inFor &&
    node.declarations.length > 1 &&
    Arr.some(node.declarations, (declaration) => declaration.initializer !== undefined)
  return Doc.group(
    Doc.concat(
      Doc.text(`${node.kind} `),
      first,
      Doc.indent(Doc.concat(...Arr.map(rest, (declaration) => Doc.concat(Doc.text(","), Doc.line, declaration))))
    ),
    { shouldBreak }
  )
}

const forInitializer = (node: Ast.VariableDeclarationList | Ast.Expression, inFor: boolean): Doc.Doc =>
  P.isTagged(node, "VariableDeclarationList")
    ? variableDeclarationList(node, inFor)
    : inFor
      ? withoutIn(node, expression)
      : operand(node, memberLevel, "left")

// The body of an `if` or loop: a block after a space, otherwise the
// statement on the same line, or indented on the next when it doesn't fit.
const clauseBody = (node: Ast.Statement): Doc.Doc =>
  P.isTagged(node, "Block")
    ? Doc.concat(Doc.text(" "), block(node))
    : Doc.group(Doc.indent(Doc.concat(Doc.line, statement(node))))

// Whether `else` after this statement would attach to an `if` inside it.
const endsWithOpenIf = (node: Ast.Statement): boolean =>
  Match.value(node).pipe(
    Match.tags({
      IfStatement: (inner) => (inner.elseStatement === undefined ? true : endsWithOpenIf(inner.elseStatement)),
      WhileStatement: (loop) => endsWithOpenIf(loop.statement),
      ForStatement: (loop) => endsWithOpenIf(loop.statement),
      ForInStatement: (loop) => endsWithOpenIf(loop.statement),
      ForOfStatement: (loop) => endsWithOpenIf(loop.statement),
      LabeledStatement: (labeled) => endsWithOpenIf(labeled.statement)
    }),
    Match.orElse(() => false)
  )

const ifStatement = (node: Ast.IfStatement): Doc.Doc => {
  const elseStatement = node.elseStatement
  const thenStatement =
    elseStatement !== undefined && !P.isTagged(node.thenStatement, "Block") && endsWithOpenIf(node.thenStatement)
      ? new Ast.Block({ statements: [node.thenStatement] })
      : node.thenStatement
  const head = Doc.concat(Doc.text("if ("), expression(node.expression), Doc.text(")"), clauseBody(thenStatement))
  if (elseStatement === undefined) {
    return head
  }
  return Doc.concat(
    head,
    P.isTagged(thenStatement, "Block") ? Doc.text(" ") : Doc.hardline,
    Doc.text("else"),
    P.isTagged(elseStatement, "IfStatement")
      ? Doc.concat(Doc.text(" "), ifStatement(elseStatement))
      : clauseBody(elseStatement)
  )
}

const optionalPart = (node: Option.Option<Ast.Expression>): Doc.Doc =>
  Option.match(node, { onNone: () => Doc.empty, onSome: (value) => Doc.concat(Doc.text(" "), expression(value)) })

const switchClause = (node: Ast.CaseClause | Ast.DefaultClause): Doc.Doc => {
  const label = P.isTagged(node, "CaseClause")
    ? Doc.concat(Doc.text("case "), expression(node.expression), Doc.text(":"))
    : Doc.text("default:")
  return Arr.match(node.statements, {
    onEmpty: () => label,
    onNonEmpty: (statements) => {
      const first = Arr.headNonEmpty(statements)
      return P.isTagged(first, "Block") && Arr.isReadonlyArrayEmpty(Arr.tailNonEmpty(statements))
        ? Doc.concat(label, Doc.text(" "), block(first))
        : Doc.concat(
            label,
            Doc.indent(Doc.concat(Doc.hardline, Doc.join(Arr.map(statements, statement), Doc.hardline)))
          )
    }
  })
}

const catchClause = (node: Ast.CatchClause): Doc.Doc =>
  Doc.concat(
    Doc.text(" catch"),
    node.variableDeclaration === undefined
      ? Doc.empty
      : Doc.concat(Doc.text(" ("), bindingName(node.variableDeclaration), typeAnnotation(node), Doc.text(")")),
    Doc.text(" "),
    block(node.block)
  )

const labelled = (keyword: string, label: { readonly label?: CoreIdentifier.Identifier }): Doc.Doc =>
  label.label === undefined
    ? Doc.text(`${keyword};`)
    : Doc.concat(Doc.text(`${keyword} `), Identifier.print(label.label), Doc.text(";"))

/**
 * Prints a statement.
 *
 * @since 0.0.0
 * @category statements
 */
export const statement = (node: Ast.Statement): Doc.Doc =>
  Match.valueTags(node, {
    Block: block,
    VariableStatement: (variable) =>
      Doc.concat(modifiers(variable.modifiers), variableDeclarationList(variable.declarationList), Doc.text(";")),
    ExpressionStatement: ({ expression: value }) =>
      Doc.concat(startsLikeStatement(value) ? parenthesized(expression(value)) : expression(value), Doc.text(";")),
    IfStatement: ifStatement,
    DoStatement: (loop) =>
      Doc.concat(
        Doc.text("do"),
        clauseBody(loop.statement),
        P.isTagged(loop.statement, "Block") ? Doc.text(" ") : Doc.hardline,
        Doc.text("while ("),
        expression(loop.expression),
        Doc.text(");")
      ),
    WhileStatement: (loop) =>
      Doc.concat(Doc.text("while ("), expression(loop.expression), Doc.text(")"), clauseBody(loop.statement)),
    ForStatement: (loop) =>
      Doc.concat(
        Doc.text("for ("),
        loop.initializer === undefined ? Doc.empty : forInitializer(loop.initializer, true),
        Doc.text(";"),
        optionalPart(Option.fromUndefinedOr(loop.condition)),
        Doc.text(";"),
        optionalPart(Option.fromUndefinedOr(loop.incrementor)),
        Doc.text(")"),
        clauseBody(loop.statement)
      ),
    ForInStatement: (loop) =>
      Doc.concat(
        Doc.text("for ("),
        forInitializer(loop.initializer, false),
        Doc.text(" in "),
        expression(loop.expression),
        Doc.text(")"),
        clauseBody(loop.statement)
      ),
    ForOfStatement: (loop) =>
      Doc.concat(
        Doc.text(loop.isAwait ? "for await (" : "for ("),
        forInitializer(loop.initializer, false),
        Doc.text(" of "),
        operand(loop.expression, assignmentLevel, "right"),
        Doc.text(")"),
        clauseBody(loop.statement)
      ),
    ContinueStatement: (jump) => labelled("continue", jump),
    BreakStatement: (jump) => labelled("break", jump),
    ReturnStatement: (jump) =>
      jump.expression === undefined
        ? Doc.text("return;")
        : Doc.concat(Doc.text("return "), expression(jump.expression), Doc.text(";")),
    ThrowStatement: (jump) => Doc.concat(Doc.text("throw "), expression(jump.expression), Doc.text(";")),
    SwitchStatement: (switchStatement) =>
      Doc.concat(
        Doc.text("switch ("),
        expression(switchStatement.expression),
        Doc.text(") "),
        Arr.isReadonlyArrayNonEmpty(switchStatement.clauses)
          ? Doc.concat(
              Doc.text("{"),
              Doc.indent(
                Doc.concat(Doc.hardline, Doc.join(Arr.map(switchStatement.clauses, switchClause), Doc.hardline))
              ),
              Doc.hardline,
              Doc.text("}")
            )
          : Doc.text("{}")
      ),
    LabeledStatement: (labeled) =>
      Doc.concat(Identifier.print(labeled.label), Doc.text(": "), statement(labeled.statement)),
    TryStatement: (tryStatement) =>
      Doc.concat(
        Doc.text("try "),
        block(tryStatement.tryBlock),
        tryStatement.catchClause === undefined ? Doc.empty : catchClause(tryStatement.catchClause),
        tryStatement.finallyBlock === undefined
          ? Doc.empty
          : Doc.concat(Doc.text(" finally "), block(tryStatement.finallyBlock))
      ),
    EmptyStatement: () => Doc.text(";"),
    DebuggerStatement: () => Doc.text("debugger;")
  })
