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
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Ast from "./Ast.ts"
import * as Comment from "./Comment.ts"
import * as Identifier from "./Identifier.ts"
import * as Literal from "./Literal.ts"

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

interface ListOptions {
  /** A trailing comma once the list breaks. */
  readonly trailingComma: boolean
  /** Break even if the list fits. */
  readonly shouldBreak: boolean
  /** The line inside the delimiters: none (`softline`) or a space (`line`) when flat. */
  readonly padding: Doc.Doc
}

// A delimited, comma-separated list that stays on one line when it fits and
// otherwise puts each item on its own line.
const delimited = (open: string, items: ReadonlyArray<Doc.Doc>, close: string, options: ListOptions): Doc.Doc =>
  Array.match(items, {
    onEmpty: () => Doc.text(`${open}${close}`),
    onNonEmpty: (nonEmpty) =>
      Doc.group(
        Doc.concat(
          Doc.text(open),
          Doc.indent(
            Doc.concat(
              options.padding,
              Doc.join(nonEmpty, Doc.concat(Doc.text(","), Doc.line)),
              options.trailingComma ? Doc.ifBreak(Doc.text(",")) : Doc.empty
            )
          ),
          options.padding,
          Doc.text(close)
        ),
        { shouldBreak: options.shouldBreak }
      )
  })

const list = (
  open: string,
  items: ReadonlyArray<Doc.Doc>,
  close: string,
  trailingComma = true,
  shouldBreak = false
): Doc.Doc => delimited(open, items, close, { trailingComma, shouldBreak, padding: Doc.softline })

const parenthesized = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const entityName = (names: Ast.EntityName): Doc.Doc => Doc.join(Array.map(names, Identifier.print), Doc.text("."))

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
    : Predicate.isTagged(node, "ComputedPropertyName")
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
    ...Array.map(
      Array.filter(typeParameterModifiers, (modifier) => node.modifiers.includes(modifier)),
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
  Array.isReadonlyArrayNonEmpty(nodes) ? list("<", Array.map(nodes, typeParameter), ">", false) : Doc.empty

const typeArguments = (nodes: ReadonlyArray<Ast.Type>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes) ? list("<", Array.map(nodes, type), ">", false) : Doc.empty

const typeAnnotation = (node: { readonly type?: Ast.Type | Ast.TypePredicate }): Doc.Doc =>
  node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), returnType(node.type))

/**
 * @since 0.0.0
 * @category parameters
 */
export const parameter = (node: Ast.Parameter): Doc.Doc =>
  Doc.concat(
    modifiers(node.modifiers),
    node.isRest ? Doc.text("...") : Doc.empty,
    Predicate.isString(node.name) ? Doc.text(node.name) : bindingName(node.name),
    node.isOptional ? Doc.text("?") : Doc.empty,
    typeAnnotation(node),
    initializer(node)
  )

// A rest parameter can't be followed by a comma. Like Prettier, parameter
// properties go one per line when there are several parameters.
const parameters = (nodes: ReadonlyArray<Ast.Parameter>): Doc.Doc =>
  list(
    "(",
    Array.map(nodes, parameter),
    ")",
    Array.match(nodes, { onEmpty: () => true, onNonEmpty: (all) => !Array.lastNonEmpty(all).isRest }),
    nodes.length > 1 && Array.some(nodes, (node) => Array.isReadonlyArrayNonEmpty(node.modifiers))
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
    FunctionType: (fn) => !Predicate.isTagged(fn.type, "TypePredicate") && isAmbiguousExtends(fn.type),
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
  Predicate.isTagged(node, "NamedTupleMember")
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
    Array.map(node.elements, tupleElement),
    "]",
    Array.match(node.elements, {
      onEmpty: () => true,
      onNonEmpty: (all) => {
        const last = Array.lastNonEmpty(all)
        return !Predicate.isTagged(last, "RestType") && !(Predicate.isTagged(last, "NamedTupleMember") && last.isRest)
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
  Comment.withTrivia(typeElementBody(node), "trivia" in node ? node : {})

const typeElementBody = (node: Ast.TypeElement): Doc.Doc =>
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
  objectBody(Array.map(members, typeElement))

const objectBody = (members: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(members)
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

// A template literal or template literal type: text, then each
// substitution and the text after it.
const template = <A extends { readonly text: string }>(
  head: string,
  spans: ReadonlyArray<A>,
  substitution: (span: A) => Doc.Doc
): Doc.Doc =>
  Doc.concat(
    Doc.text(`\`${Literal.templateText(head)}`),
    ...Array.map(spans, (span) =>
      Doc.concat(Doc.text("${"), substitution(span), Doc.text(`}${Literal.templateText(span.text)}`))
    ),
    Doc.text("`")
  )

const templateLiteralType = (node: Ast.TemplateLiteralType): Doc.Doc =>
  template(node.head, node.spans, (span) => type(span.type))

const importType = (node: Ast.ImportType): Doc.Doc =>
  Doc.concat(
    Doc.text(node.isTypeOf ? "typeof import(" : "import("),
    Literal.print(Literal.string(node.argument)),
    Doc.text(")"),
    ...Array.map(node.qualifier, (name) => Doc.concat(Doc.text("."), Identifier.print(name))),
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
        Array.map(union.types, (member) =>
          Predicate.isTagged(member, "IntersectionType") ? parenthesized(type(member)) : at(Level.union, member)
        )
      ),
    IntersectionType: (intersection) =>
      constituents(
        "&",
        Array.map(intersection.types, (member) => at(Level.intersection, member))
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
  Predicate.isTagged(node, "TypePredicate")
    ? Doc.concat(
        node.asserts ? Doc.text("asserts ") : Doc.empty,
        Predicate.isString(node.parameterName) ? Doc.text(node.parameterName) : Identifier.print(node.parameterName),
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
  Array.match(elements, {
    onEmpty: () => false,
    onNonEmpty: (all) => {
      const last = Array.lastNonEmpty(all)
      return Predicate.isTagged(last, "BindingElement") && last.isRest
    }
  })

// A hole at the end of an array needs its own comma: `[a, ,]` has two
// elements, `[a, ]` only one.
const endsWithHole = (elements: ReadonlyArray<{ readonly _tag: string }>): boolean =>
  Array.match(elements, {
    onEmpty: () => false,
    onNonEmpty: (all) => Predicate.isTagged(Array.lastNonEmpty(all), "OmittedExpression")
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
  delimited("{", items, "}", { trailingComma, shouldBreak: false, padding: Doc.line })

/**
 * Prints a binding: a name, or an object or array destructuring pattern.
 *
 * @since 0.0.0
 * @category binding patterns
 */
export const bindingName = (node: Ast.BindingName): Doc.Doc =>
  Predicate.isTagged(node, "ObjectBindingPattern")
    ? braced(Array.map(node.elements, bindingElement), !endsWithRest(node.elements))
    : Predicate.isTagged(node, "ArrayBindingPattern")
      ? arrayElements(
          Array.map(node.elements, (element) =>
            Predicate.isTagged(element, "OmittedExpression") ? Doc.empty : bindingElement(element)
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
    JsxElement: () => primaryLevel,
    JsxFragment: () => primaryLevel,
    BinaryExpression: (binary) => binaryLevels[binary.operator],
    ConditionalExpression: () => conditionalLevel,
    ArrowFunction: () => assignmentLevel,
    YieldExpression: () => assignmentLevel
  })

const isCoalesce = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "BinaryExpression") && node.operator === "??"
const isLogical = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "BinaryExpression") && (node.operator === "||" || node.operator === "&&")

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
      JsxElement: () => node,
      JsxFragment: () => node,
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
  return Predicate.isTagged(first, "ObjectLiteralExpression") || Predicate.isTagged(first, "FunctionExpression")
}

const hasOptionalChain = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "PropertyAccessExpression") ||
  Predicate.isTagged(node, "ElementAccessExpression") ||
  Predicate.isTagged(node, "CallExpression")
    ? node.isOptional || hasOptionalChain(node.expression)
    : Predicate.isTagged(node, "NonNullExpression")
      ? hasOptionalChain(node.expression)
      : false

const hasCall = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "CallExpression") || Predicate.isTagged(node, "ImportCall")
    ? true
    : Predicate.isTagged(node, "PropertyAccessExpression") ||
        Predicate.isTagged(node, "ElementAccessExpression") ||
        Predicate.isTagged(node, "NonNullExpression") ||
        Predicate.isTagged(node, "ExpressionWithTypeArguments")
      ? hasCall(node.expression)
      : Predicate.isTagged(node, "TaggedTemplateExpression") && hasCall(node.tag)

// `1.toString()` reads the dot as a decimal point.
const isBareInteger = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "NumericLiteral") && node.radix === "decimal" && /^\d+$/.test(String(node.value))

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
  template(node.head, node.spans, (span) => expression(span.expression))

const spreadable = (node: Ast.Expression | Ast.SpreadElement): Doc.Doc =>
  Predicate.isTagged(node, "SpreadElement")
    ? Doc.concat(Doc.text("..."), operand(node.expression, assignmentLevel, "right"))
    : operand(node, assignmentLevel, "right")

const isHuggable = (node: Ast.Expression | Ast.SpreadElement): boolean =>
  Predicate.isTagged(node, "ArrowFunction") ||
  Predicate.isTagged(node, "FunctionExpression") ||
  Predicate.isTagged(node, "ObjectLiteralExpression") ||
  Predicate.isTagged(node, "ArrayLiteralExpression")

// A last argument that is a function or a literal hugs the parentheses, as
// Prettier prints a callback: `f(a, (x) => {` rather than breaking every
// argument onto its own line.
const callArguments = (nodes: ReadonlyArray<Ast.Expression | Ast.SpreadElement>): Doc.Doc =>
  Array.match(nodes, {
    onEmpty: () => Doc.text("()"),
    onNonEmpty: (all) => {
      const init = Array.initNonEmpty(all)
      const last = Array.lastNonEmpty(all)
      return isHuggable(last) && !Array.some(init, isHuggable)
        ? Doc.concat(
            Doc.text("("),
            ...Array.map(init, (argument) => Doc.concat(spreadable(argument), Doc.text(", "))),
            spreadable(last),
            Doc.text(")")
          )
        : list("(", Array.map(all, spreadable), ")")
    }
  })

// The links of a member chain after its head: `.name`, `[index]`, `!` and
// argument lists, outermost last.
type Link = Ast.PropertyAccessExpression | Ast.ElementAccessExpression | Ast.CallExpression | Ast.NonNullExpression

const isLink = (node: Ast.Expression): node is Link =>
  Predicate.isTagged(node, "PropertyAccessExpression") ||
  Predicate.isTagged(node, "ElementAccessExpression") ||
  Predicate.isTagged(node, "CallExpression") ||
  Predicate.isTagged(node, "NonNullExpression")

interface MemberChain {
  readonly head: Ast.Expression
  readonly links: Array.NonEmptyReadonlyArray<Link>
}

const chain = (node: Link): MemberChain => {
  const inner = node.expression
  if (isLink(inner) && !Precedence.needsParens(memberLevel, expressionLevel(inner), "left")) {
    const rest = chain(inner)
    return { head: rest.head, links: Array.append(rest.links, node) }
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
  Array.reduce(links, Array.empty<ReadonlyArray<Link>>(), (groups, next) =>
    Predicate.isTagged(next, "PropertyAccessExpression") || !Array.isReadonlyArrayNonEmpty(groups)
      ? [...groups, [next]]
      : [...Array.initNonEmpty(groups), [...Array.lastNonEmpty(groups), next]]
  )

// Prettier keeps a chain's first link on the head's line when the head is
// `this`, a name no wider than an indent, or a capitalised (factory) name.
const isShortOrFactory = (name: string): boolean => name.length <= 2 || /^[A-Z]|^[$_]+$/.test(name)

// A chain of three or more calls breaks before each `.` when it doesn't
// fit.
const memberChain = (node: Link): Doc.Doc => {
  const { head, links } = chain(node)
  const headDoc = memberObject(head)
  const calls = Array.filter(links, (next) => Predicate.isTagged(next, "CallExpression")).length
  if (calls < 3) {
    return Doc.concat(headDoc, ...Array.map(links, link))
  }
  const groups = linkGroups(links)
  const keepFirst =
    Predicate.isTagged(head, "ThisExpression") ||
    (Predicate.isTagged(head, "IdentifierReference") && isShortOrFactory(head.name.text))
  const [attached, rest] = keepFirst ? Array.splitAt(groups, 1) : [[], groups]
  return Doc.group(
    Doc.concat(
      headDoc,
      ...Array.map(Array.flatten(attached), link),
      Doc.indent(Doc.concat(...Array.map(rest, (group) => Doc.concat(Doc.softline, ...Array.map(group, link)))))
    )
  )
}

// Same-level operands of a left-associative operator are flattened so a
// long chain breaks after each operator at one indentation.
interface BinaryChain {
  readonly first: Ast.Expression
  readonly rest: Array.NonEmptyReadonlyArray<Ast.BinaryExpression>
}

const binaryChain = (node: Ast.BinaryExpression): BinaryChain => {
  const left = node.left
  if (
    Predicate.isTagged(left, "BinaryExpression") &&
    binaryLevels[left.operator] === binaryLevels[node.operator] &&
    binaryLevels[node.operator].associativity === "left" &&
    !mustParenthesize(node, left, "left")
  ) {
    const inner = binaryChain(left)
    return { first: inner.first, rest: Array.append(inner.rest, node) }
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
  const firstParent = Array.headNonEmpty(rest)
  return Doc.group(
    Doc.concat(
      binarySide(firstParent, first, "left"),
      Doc.indent(
        Doc.concat(
          ...Array.map(rest, (part) =>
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
      ArrowFunction: (arrow) => !Predicate.isTagged(arrow.body, "Block") && endsWithType(arrow.body)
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
  Predicate.isTagged(node, "CallExpression") ||
  Predicate.isTagged(node, "NewExpression") ||
  Predicate.isTagged(node, "ObjectLiteralExpression") ||
  Predicate.isTagged(node, "ArrayLiteralExpression") ||
  Predicate.isTagged(node, "TemplateExpression") ||
  Predicate.isTagged(node, "ArrowFunction") ||
  Predicate.isTagged(node, "JsxElement") ||
  Predicate.isTagged(node, "JsxFragment")

const arrowBody = (node: Ast.Block | Ast.Expression): Doc.Doc => {
  if (Predicate.isTagged(node, "Block")) {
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
    ...Array.map(
      Array.filter(modifierOrder, (modifier) => nodes.includes(modifier)),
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
    Array.map(node.elements, (element) =>
      Predicate.isTagged(element, "OmittedExpression") ? Doc.empty : spreadable(element)
    ),
    true,
    endsWithHole(node.elements)
  )

const prefixOperand = (operator: string, node: Ast.Expression): Doc.Doc => {
  // `- -x` and `+ +x` would print as a decrement or increment.
  const first = leftmost(node)
  const clashes =
    (operator === "-" || operator === "+") &&
    ((Predicate.isTagged(first, "PrefixUnaryExpression") && first.operator.startsWith(operator)) ||
      (operator === "-" && Predicate.isTagged(first, "NumericLiteral") && Literal.isNegative(first)) ||
      (operator === "-" && Predicate.isTagged(first, "BigIntLiteral") && Literal.isNegative(first)))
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
    ObjectLiteralExpression: (object) => braced(Array.map(object.properties, objectLiteralElement), true),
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
        Predicate.isString(as.type) ? Doc.text(as.type) : type(as.type)
      ),
    SatisfiesExpression: (satisfies) =>
      Doc.concat(operand(satisfies.expression, relationalLevel, "left"), Doc.text(" satisfies "), type(satisfies.type)),
    JsxElement: jsx,
    JsxFragment: jsx
  })

// ---------------------------------------------------------------------------
// JSX
// ---------------------------------------------------------------------------

const jsxTagName = (node: Ast.JsxTagName): Doc.Doc =>
  Predicate.isTagged(node, "JsxIdentifier")
    ? Doc.text(node.name)
    : Predicate.isTagged(node, "JsxNamespacedName")
      ? Doc.text(`${node.namespace}:${node.name}`)
      : entityName(node)

const jsxAttributeName = (node: Ast.JsxIdentifier | Ast.JsxNamespacedName): Doc.Doc => jsxTagName(node)

// JSX strings have no escapes, only HTML entities, so `&` is written as an
// entity in case it would start one.
const jsxString = (node: Literal.StringLiteral): Doc.Doc => {
  const quote = node.value.includes('"') ? "'" : '"'
  return Doc.text(`${quote}${node.value.replace(/&/g, "&amp;")}${quote}`)
}

const jsxBraced = (node: Ast.Expression): Doc.Doc =>
  Doc.concat(Doc.text("{"), operand(node, assignmentLevel, "right"), Doc.text("}"))

const jsxAttribute = (node: Ast.JsxAttribute | Ast.JsxSpreadAttribute): Doc.Doc =>
  Predicate.isTagged(node, "JsxSpreadAttribute")
    ? Doc.concat(Doc.text("{..."), operand(node.expression, assignmentLevel, "right"), Doc.text("}"))
    : Doc.concat(
        jsxAttributeName(node.name),
        node.initializer === undefined
          ? Doc.empty
          : Doc.concat(
              Doc.text("="),
              Predicate.isTagged(node.initializer, "JsxExpression")
                ? jsxExpressionChild(node.initializer)
                : jsxString(node.initializer)
            )
      )

const jsxExpressionChild = (node: Ast.JsxExpression): Doc.Doc =>
  node.expression === undefined ? Doc.text("{}") : jsxBraced(node.expression)

const jsxEntities = HashMap.make(["&", "&amp;"], ["<", "&lt;"], [">", "&gt;"], ["{", "&#123;"], ["}", "&#125;"])

const jsxWord = (text: string): Doc.Doc =>
  Doc.text(text.replace(/[&<>{}]/g, (char) => Option.getOrElse(HashMap.get(jsxEntities, char), () => char)))

// Text, a JSX expression, or an element or fragment, which sits on its own
// line once its parent breaks.
interface JsxContent {
  readonly kind: "word" | "inline" | "block"
  readonly doc: Doc.Doc
}

interface JsxSpace {
  readonly kind: "space"
}

type JsxItem = JsxContent | JsxSpace

const space: JsxItem = { kind: "space" }
const word = (doc: Doc.Doc): JsxItem => ({ kind: "word", doc })
const inline = (doc: Doc.Doc): JsxItem => ({ kind: "inline", doc })
const blockItem = (doc: Doc.Doc): JsxItem => ({ kind: "block", doc })

// JSX drops whitespace next to a line break, so only single spaces stay as
// text (where a break may replace them); other whitespace, as TypeScript
// counts it, prints as a string expression.
const jsxWhitespace = /^[\s\u0085\u200B]/u

const jsxTextItems = (text: string): ReadonlyArray<JsxItem> =>
  Array.map(text.match(/[\s\u0085\u200B]+|[^\s\u0085\u200B]+/gu) ?? [], (run) =>
    run === " " ? space : jsxWhitespace.test(run) ? inline(jsxBraced(Literal.string(run))) : word(jsxWord(run))
  )

const jsxItems = (children: ReadonlyArray<Ast.JsxChild>): ReadonlyArray<JsxItem> =>
  Array.flatMap(children, (child): ReadonlyArray<JsxItem> =>
    Match.valueTags(child, {
      JsxText: (text) => jsxTextItems(text.text),
      JsxExpression: (inner) => [inline(jsxExpressionChild(inner))],
      JsxElement: (element) => [blockItem(jsxElement(element))],
      JsxFragment: (fragment) => [blockItem(jsxFragment(fragment))]
    })
  )

// A space that survives a line break: `{" "}` before it, a plain space when
// the line doesn't break.
const jsxSpace = Doc.ifBreak(Doc.concat(Doc.text('{" "}'), Doc.softline), Doc.text(" "))

const jsxSeparator = (previous: JsxContent, next: JsxContent, spaced: boolean): Doc.Doc => {
  if (previous.kind === "block" || next.kind === "block") {
    return spaced ? jsxSpace : Doc.softline
  }
  if (previous.kind === "word" && next.kind === "word") {
    return spaced ? Doc.group(Doc.line) : Doc.empty
  }
  return Doc.group(spaced ? jsxSpace : Doc.softline)
}

const isSpace = (item: JsxItem): boolean => item.kind === "space"

// Text flows to fill each line; elements take a line each once the parent
// breaks, and spaces at the edges are kept with `{" "}`.
const jsxChildren = (items: ReadonlyArray<JsxItem>): Doc.Doc => {
  const edge = Doc.ifBreak(Doc.text('{" "}'), Doc.text(" "))
  const leading = Option.exists(Array.head(items), isSpace)
  const trailing = Option.exists(Array.last(items), isSpace)
  const parts = Array.reduce(
    items,
    { docs: Array.empty<Doc.Doc>(), previous: Option.none<JsxContent>(), spaced: false },
    (state, item) =>
      item.kind === "space"
        ? { ...state, spaced: true }
        : {
            docs: [
              ...state.docs,
              Option.match(state.previous, {
                onNone: () => item.doc,
                onSome: (previous) => Doc.concat(jsxSeparator(previous, item, state.spaced), item.doc)
              })
            ],
            previous: Option.some(item),
            spaced: false
          }
  )
  return Doc.concat(
    leading ? edge : Doc.empty,
    ...parts.docs,
    trailing && Option.isSome(parts.previous) ? edge : Doc.empty
  )
}

// Like Prettier, an element breaks when it holds another element or more
// than one expression.
const jsxBody = (open: Doc.Doc, children: ReadonlyArray<Ast.JsxChild>, close: Doc.Doc): Doc.Doc => {
  const items = jsxItems(children)
  const shouldBreak =
    Array.some(items, (item) => item.kind === "block") ||
    Array.filter(children, (child) => Predicate.isTagged(child, "JsxExpression")).length > 1
  return Doc.group(Doc.concat(open, Doc.indent(Doc.concat(Doc.softline, jsxChildren(items))), Doc.softline, close), {
    shouldBreak
  })
}

const jsxElement = (node: Ast.JsxElement): Doc.Doc => {
  const name = Doc.concat(jsxTagName(node.tagName), typeArguments(node.typeArguments))
  const attributes = Array.map(node.attributes, jsxAttribute)
  const hasAttributes = Array.isReadonlyArrayNonEmpty(attributes)
  const attributeLines = Doc.indent(
    Doc.concat(...Array.map(attributes, (attribute) => Doc.concat(Doc.line, attribute)))
  )
  if (Array.isReadonlyArrayEmpty(node.children)) {
    return Doc.group(Doc.concat(Doc.text("<"), name, attributeLines, Doc.line, Doc.text("/>")))
  }
  const open = Doc.group(
    Doc.concat(Doc.text("<"), name, attributeLines, hasAttributes ? Doc.softline : Doc.empty, Doc.text(">"))
  )
  return jsxBody(open, node.children, Doc.concat(Doc.text("</"), jsxTagName(node.tagName), Doc.text(">")))
}

const jsxFragment = (node: Ast.JsxFragment): Doc.Doc =>
  Array.isReadonlyArrayEmpty(node.children)
    ? Doc.text("<></>")
    : jsxBody(Doc.text("<>"), node.children, Doc.text("</>"))

// JSX that spans several lines goes in parentheses, Prettier style.
const jsx = (node: Ast.JsxElement | Ast.JsxFragment): Doc.Doc =>
  Doc.group(
    Doc.concat(
      Doc.ifBreak(Doc.text("(")),
      Doc.indent(
        Doc.concat(Doc.softline, Predicate.isTagged(node, "JsxElement") ? jsxElement(node) : jsxFragment(node))
      ),
      Doc.softline,
      Doc.ifBreak(Doc.text(")"))
    )
  )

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
  Array.isReadonlyArrayNonEmpty(node.statements)
    ? Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(Array.map(node.statements, statement), Doc.hardline))),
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
  const [first, ...rest] = Array.map(node.declarations, (declaration) => variableDeclaration(declaration, inFor))
  const shouldBreak =
    !inFor &&
    node.declarations.length > 1 &&
    Array.some(node.declarations, (declaration) => declaration.initializer !== undefined)
  return Doc.group(
    Doc.concat(
      Doc.text(`${node.kind} `),
      first,
      Doc.indent(Doc.concat(...Array.map(rest, (declaration) => Doc.concat(Doc.text(","), Doc.line, declaration))))
    ),
    { shouldBreak }
  )
}

const forInitializer = (node: Ast.VariableDeclarationList | Ast.Expression, inFor: boolean): Doc.Doc =>
  Predicate.isTagged(node, "VariableDeclarationList")
    ? variableDeclarationList(node, inFor)
    : inFor
      ? withoutIn(node, expression)
      : operand(node, memberLevel, "left")

// The body of an `if` or loop: a block after a space, otherwise the
// statement on the same line, or indented on the next when it doesn't fit.
const clauseBody = (node: Ast.Statement): Doc.Doc =>
  Predicate.isTagged(node, "Block")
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
    elseStatement !== undefined &&
    !Predicate.isTagged(node.thenStatement, "Block") &&
    endsWithOpenIf(node.thenStatement)
      ? new Ast.Block({ statements: [node.thenStatement] })
      : node.thenStatement
  const head = Doc.concat(Doc.text("if ("), expression(node.expression), Doc.text(")"), clauseBody(thenStatement))
  if (elseStatement === undefined) {
    return head
  }
  return Doc.concat(
    head,
    Predicate.isTagged(thenStatement, "Block") ? Doc.text(" ") : Doc.hardline,
    Doc.text("else"),
    Predicate.isTagged(elseStatement, "IfStatement")
      ? Doc.concat(Doc.text(" "), ifStatement(elseStatement))
      : clauseBody(elseStatement)
  )
}

const optionalPart = (node: Option.Option<Ast.Expression>): Doc.Doc =>
  Option.match(node, { onNone: () => Doc.empty, onSome: (value) => Doc.concat(Doc.text(" "), expression(value)) })

const switchClause = (node: Ast.CaseClause | Ast.DefaultClause): Doc.Doc => {
  const label = Predicate.isTagged(node, "CaseClause")
    ? Doc.concat(Doc.text("case "), expression(node.expression), Doc.text(":"))
    : Doc.text("default:")
  return Array.match(node.statements, {
    onEmpty: () => label,
    onNonEmpty: (statements) => {
      const first = Array.headNonEmpty(statements)
      return Predicate.isTagged(first, "Block") && Array.isReadonlyArrayEmpty(Array.tailNonEmpty(statements))
        ? Doc.concat(label, Doc.text(" "), block(first))
        : Doc.concat(
            label,
            Doc.indent(Doc.concat(Doc.hardline, Doc.join(Array.map(statements, statement), Doc.hardline)))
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
  Comment.withTrivia(statementBody(node), "trivia" in node ? node : {})

const statementBody = (node: Ast.Statement): Doc.Doc =>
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
        Predicate.isTagged(loop.statement, "Block") ? Doc.text(" ") : Doc.hardline,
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
        Array.isReadonlyArrayNonEmpty(switchStatement.clauses)
          ? Doc.concat(
              Doc.text("{"),
              Doc.indent(
                Doc.concat(Doc.hardline, Doc.join(Array.map(switchStatement.clauses, switchClause), Doc.hardline))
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
    DebuggerStatement: () => Doc.text("debugger;"),
    FunctionDeclaration: functionDeclaration,
    ClassDeclaration: classDeclaration,
    InterfaceDeclaration: interfaceDeclaration,
    TypeAliasDeclaration: (alias) =>
      Doc.concat(
        modifiers(alias.modifiers),
        Doc.text("type "),
        Identifier.print(alias.name),
        typeParameters(alias.typeParameters),
        Doc.text(" = "),
        type(alias.type),
        Doc.text(";")
      ),
    EnumDeclaration: enumDeclaration,
    ModuleDeclaration: moduleDeclaration,
    ImportDeclaration: importDeclaration,
    ImportEqualsDeclaration: (alias) =>
      Doc.concat(
        modifiers(alias.modifiers),
        Doc.text(alias.isTypeOnly ? "import type " : "import "),
        Identifier.print(alias.name),
        Doc.text(" = "),
        Predicate.isTagged(alias.moduleReference, "ExternalModuleReference")
          ? Doc.concat(Doc.text("require("), Literal.print(alias.moduleReference.expression), Doc.text(")"))
          : entityName(alias.moduleReference),
        Doc.text(";")
      ),
    ExportDeclaration: exportDeclaration,
    ExportAssignment: (assignment) =>
      assignment.isExportEquals
        ? Doc.concat(Doc.text("export = "), operand(assignment.expression, assignmentLevel, "right"), Doc.text(";"))
        : Doc.concat(Doc.text("export default "), exportedDefault(assignment.expression), Doc.text(";"))
  })

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

const blankLine = Doc.concat(Doc.hardline, Doc.hardline)

// Lines up nodes one per line, with a blank line between them unless `tight`
// says the pair belongs together.
const separated = <A>(
  nodes: ReadonlyArray<A>,
  print: (node: A) => Doc.Doc,
  tight: (previous: A, next: A) => boolean
): Doc.Doc =>
  Doc.concat(
    ...Array.map(nodes, (node, index) =>
      Option.match(Array.get(nodes, index - 1), {
        onNone: () => print(node),
        onSome: (previous) => Doc.concat(tight(previous, node) ? Doc.hardline : blankLine, print(node))
      })
    )
  )

// Members in braces, always on their own lines, or `{}`.
const bracedLines = (members: Doc.Doc, isEmpty: boolean): Doc.Doc =>
  isEmpty
    ? Doc.text("{}")
    : Doc.concat(Doc.text("{"), Doc.indent(Doc.concat(Doc.hardline, members)), Doc.hardline, Doc.text("}"))

// `@a.b` and `@a.b(args)` need no parentheses; any other decorator does.
const isDecoratorPath = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "IdentifierReference") ||
  (Predicate.isTagged(node, "PropertyAccessExpression") && !node.isOptional && isDecoratorPath(node.expression))

const decorator = (node: Ast.Decorator): Doc.Doc => {
  const value = node.expression
  const isBare =
    isDecoratorPath(value) ||
    (Predicate.isTagged(value, "CallExpression") && !value.isOptional && isDecoratorPath(value.expression))
  return Doc.concat(Doc.text("@"), isBare ? expression(value) : parenthesized(expression(value)))
}

/**
 * Prints decorators each on its own line, before what they decorate.
 */
const decorated = (node: { readonly decorators: ReadonlyArray<Ast.Decorator> }, doc: Doc.Doc): Doc.Doc =>
  Doc.concat(...Array.map(node.decorators, (each) => Doc.concat(decorator(each), Doc.hardline)), doc)

const bodyOrSemicolon = (node: { readonly body?: Ast.Block }): Doc.Doc =>
  node.body === undefined ? Doc.text(";") : body(node)

const functionDeclaration = (node: Ast.FunctionDeclaration): Doc.Doc =>
  Doc.concat(
    modifiers(node.modifiers),
    Doc.text(node.isGenerator ? "function*" : "function"),
    node.name === undefined ? Doc.empty : Doc.concat(Doc.text(" "), Identifier.print(node.name)),
    signature(node),
    typeAnnotation(node),
    bodyOrSemicolon(node)
  )

const classElement = (node: Ast.ClassElement): Doc.Doc =>
  Comment.withTrivia(
    Match.valueTags(node, {
      PropertyDeclaration: (property) =>
        decorated(
          property,
          Doc.concat(
            modifiers(property.modifiers),
            propertyName(property.name),
            optionalMark(property.isOptional),
            property.isDefinite ? Doc.text("!") : Doc.empty,
            typeAnnotation(property),
            initializer(property),
            Doc.text(";")
          )
        ),
      MethodDeclaration: (member) =>
        decorated(member, Doc.concat(method(member), member.body === undefined ? Doc.text(";") : Doc.empty)),
      GetAccessorDeclaration: (member) =>
        decorated(member, Doc.concat(method(member), member.body === undefined ? Doc.text(";") : Doc.empty)),
      SetAccessorDeclaration: (member) =>
        decorated(member, Doc.concat(method(member), member.body === undefined ? Doc.text(";") : Doc.empty)),
      ConstructorDeclaration: (constructor) =>
        Doc.concat(
          modifiers(constructor.modifiers),
          Doc.text("constructor"),
          parameters(constructor.parameters),
          bodyOrSemicolon(constructor)
        ),
      IndexSignature: (index) => Doc.concat(typeElement(index), Doc.text(";")),
      ClassStaticBlockDeclaration: (staticBlock) => Doc.concat(Doc.text("static "), block(staticBlock.body))
    }),
    "trivia" in node ? node : {}
  )

// Fields sit together, and so do signatures without bodies (overloads and
// abstract members); anything with a body is set off by blank lines.
const isCompactMember = (node: Ast.ClassElement): boolean =>
  Match.valueTags(node, {
    PropertyDeclaration: () => true,
    IndexSignature: () => true,
    MethodDeclaration: (member) => member.body === undefined,
    GetAccessorDeclaration: (member) => member.body === undefined,
    SetAccessorDeclaration: (member) => member.body === undefined,
    ConstructorDeclaration: (member) => member.body === undefined,
    ClassStaticBlockDeclaration: () => false
  })

/**
 * Prints a class body, one member per line.
 *
 * @since 0.0.0
 * @category classes
 */
export const classBody = (members: ReadonlyArray<Ast.ClassElement>): Doc.Doc =>
  bracedLines(
    separated(members, classElement, (previous, next) => isCompactMember(previous) && isCompactMember(next)),
    Array.isReadonlyArrayEmpty(members)
  )

const heritage = (keyword: string, types: ReadonlyArray<Ast.TypeReference>): ReadonlyArray<Doc.Doc> =>
  Array.match(types, {
    onEmpty: () => [],
    onNonEmpty: (nonEmpty) => [Doc.concat(Doc.text(`${keyword} `), Doc.join(Array.map(nonEmpty, type), Doc.text(", ")))]
  })

// `extends` and `implements` clauses stay on the declaration's line, or move
// to their own lines when they don't fit.
const heritageClauses = (clauses: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.indent(Doc.concat(...Array.map(clauses, (clause) => Doc.concat(Doc.line, clause))))

// Once the heritage clauses break, Prettier puts the body's brace on its own
// line, unless the body is empty.
const classDeclaration = (node: Ast.ClassDeclaration): Doc.Doc => {
  const clauses = [
    ...(node.superclass === undefined
      ? []
      : [Doc.concat(Doc.text("extends "), operand(node.superclass, memberLevel, "left"))]),
    ...heritage("implements", node.implements)
  ]
  const braceOnOwnLine = Array.isReadonlyArrayNonEmpty(clauses) && Array.isReadonlyArrayNonEmpty(node.members)
  return decorated(
    node,
    Doc.concat(
      Doc.group(
        Doc.concat(
          modifiers(node.modifiers),
          Doc.text("class"),
          node.name === undefined ? Doc.empty : Doc.concat(Doc.text(" "), Identifier.print(node.name)),
          typeParameters(node.typeParameters),
          heritageClauses(clauses),
          braceOnOwnLine ? Doc.line : Doc.text(" ")
        )
      ),
      classBody(node.members)
    )
  )
}

const interfaceDeclaration = (node: Ast.InterfaceDeclaration): Doc.Doc =>
  Doc.concat(
    Doc.group(
      Doc.concat(
        modifiers(node.modifiers),
        Doc.text("interface "),
        Identifier.print(node.name),
        typeParameters(node.typeParameters),
        heritageClauses(heritage("extends", node.extends))
      )
    ),
    Doc.text(" "),
    bracedLines(
      Doc.join(
        Array.map(node.members, (member) => Doc.concat(typeElement(member), Doc.text(";"))),
        Doc.hardline
      ),
      Array.isReadonlyArrayEmpty(node.members)
    )
  )

const enumMember = (node: Ast.EnumMember): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      Schema.is(Literal.StringLiteral)(node.name) ? Literal.print(node.name) : Identifier.print(node.name),
      initializer(node),
      Doc.text(",")
    ),
    node
  )

const enumDeclaration = (node: Ast.EnumDeclaration): Doc.Doc =>
  Doc.concat(
    modifiers(node.modifiers),
    Doc.text("enum "),
    Identifier.print(node.name),
    Doc.text(" "),
    bracedLines(Doc.join(Array.map(node.members, enumMember), Doc.hardline), Array.isReadonlyArrayEmpty(node.members))
  )

const moduleName = (name: Ast.ModuleDeclaration["name"]): Doc.Doc =>
  name === "global"
    ? Doc.text("global")
    : Schema.is(Literal.StringLiteral)(name)
      ? Doc.concat(Doc.text("module "), Literal.print(name))
      : Doc.concat(Doc.text("namespace "), entityName(name))

const moduleDeclaration = (node: Ast.ModuleDeclaration): Doc.Doc =>
  Doc.concat(
    modifiers(node.modifiers),
    moduleName(node.name),
    node.body === undefined
      ? Doc.text(";")
      : Doc.concat(Doc.text(" "), bracedLines(statements(node.body), Array.isReadonlyArrayEmpty(node.body)))
  )

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------

const moduleExportName = (node: Ast.ModuleExportName): Doc.Doc =>
  Schema.is(Literal.StringLiteral)(node) ? Literal.print(node) : Identifier.print(node)

const specifier = (node: Ast.ImportSpecifier | Ast.ExportSpecifier): Doc.Doc =>
  Doc.concat(
    node.isTypeOnly ? Doc.text("type ") : Doc.empty,
    node.propertyName === undefined ? Doc.empty : Doc.concat(moduleExportName(node.propertyName), Doc.text(" as ")),
    moduleExportName(node.name)
  )

const fromClause = (node: {
  readonly moduleSpecifier?: Literal.StringLiteral
  readonly attributes: ReadonlyArray<Ast.ImportAttribute>
}): Doc.Doc =>
  node.moduleSpecifier === undefined
    ? Doc.empty
    : Doc.concat(Doc.text(" from "), Literal.print(node.moduleSpecifier), attributes(node.attributes))

const attributes = (nodes: ReadonlyArray<Ast.ImportAttribute>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes)
    ? Doc.concat(
        Doc.text(" with "),
        braced(
          Array.map(nodes, (attribute) =>
            Doc.concat(moduleExportName(attribute.name), Doc.text(": "), Literal.print(attribute.value))
          ),
          true
        )
      )
    : Doc.empty

const importClause = (node: Ast.ImportDeclaration): ReadonlyArray<Doc.Doc> => [
  ...(node.name === undefined ? [] : [Identifier.print(node.name)]),
  ...(node.namedBindings === undefined
    ? []
    : [
        Predicate.isTagged(node.namedBindings, "NamespaceImport")
          ? Doc.concat(Doc.text("* as "), Identifier.print(node.namedBindings.name))
          : braced(Array.map(node.namedBindings.elements, specifier), true)
      ])
]

const importDeclaration = (node: Ast.ImportDeclaration): Doc.Doc =>
  Array.match(importClause(node), {
    onEmpty: () =>
      Doc.concat(Doc.text("import "), Literal.print(node.moduleSpecifier), attributes(node.attributes), Doc.text(";")),
    onNonEmpty: (clause) =>
      Doc.concat(
        Doc.text(node.isTypeOnly ? "import type " : "import "),
        Doc.join(clause, Doc.text(", ")),
        fromClause(node),
        Doc.text(";")
      )
  })

const exportDeclaration = (node: Ast.ExportDeclaration): Doc.Doc =>
  Doc.concat(
    Doc.text(node.isTypeOnly ? "export type " : "export "),
    node.exportClause === undefined
      ? Doc.text("*")
      : Predicate.isTagged(node.exportClause, "NamespaceExport")
        ? Doc.concat(Doc.text("* as "), moduleExportName(node.exportClause.name))
        : braced(Array.map(node.exportClause.elements, specifier), true),
    fromClause(node),
    Doc.text(";")
  )

// `export default function () {}.name` would read as a declaration.
const exportedDefault = (node: Ast.Expression): Doc.Doc => {
  const first = leftmost(node)
  return Predicate.isTagged(first, "FunctionExpression") && first !== node
    ? parenthesized(expression(node))
    : operand(node, assignmentLevel, "right")
}

// Imports and re-exports sit together, and so do a function's overloads.
const isTight = (previous: Ast.Statement, next: Ast.Statement): boolean =>
  ((Predicate.isTagged(previous, "ImportDeclaration") || Predicate.isTagged(previous, "ImportEqualsDeclaration")) &&
    (Predicate.isTagged(next, "ImportDeclaration") || Predicate.isTagged(next, "ImportEqualsDeclaration"))) ||
  (Predicate.isTagged(previous, "ExportDeclaration") &&
    previous.moduleSpecifier !== undefined &&
    Predicate.isTagged(next, "ExportDeclaration") &&
    next.moduleSpecifier !== undefined) ||
  (Predicate.isTagged(previous, "FunctionDeclaration") &&
    previous.body === undefined &&
    Predicate.isTagged(next, "FunctionDeclaration") &&
    previous.name?.text === next.name?.text)

/**
 * Prints the statements of a module or namespace body, a blank line
 * between declarations; imports, re-exports and overloads sit together.
 *
 * @since 0.0.0
 * @category files
 */
export const statements = (nodes: ReadonlyArray<Ast.Statement>): Doc.Doc => separated(nodes, statement, isTight)

/**
 * Prints a whole source file: its header comment, a blank line, then its
 * statements. Print the result with `SourceFile.make` and `SourceFile.print`
 * (or `Emitter.emit`) from the core package to get the final newline.
 *
 * @since 0.0.0
 * @category files
 */
export const sourceFile = (node: Ast.SourceFile): Doc.Doc => {
  const header = Array.map(node.trivia?.leading ?? [], Comment.print)
  const content = statements(node.statements)
  return Array.match(header, {
    onEmpty: () => content,
    onNonEmpty: (comments) =>
      Array.isReadonlyArrayEmpty(node.statements)
        ? Doc.join(comments, Doc.hardline)
        : Doc.concat(Doc.join(comments, Doc.hardline), blankLine, content)
  })
}
