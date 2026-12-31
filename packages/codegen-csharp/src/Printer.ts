/**
 * Prints C# syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made, and parentheses go in wherever the grammar needs them.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Ast from "./Ast.ts"
import * as Comment from "./Comment.ts"
import * as Identifier from "./Identifier.ts"
import * as Strings from "./internal/string.ts"
import * as Literal from "./Literal.ts"

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/**
 * A delimited, comma-separated list that stays on one line when it fits and
 * otherwise puts each item on its own line. C# allows no trailing comma in
 * most lists, so there is none.
 */
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(items)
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
  Predicate.isTagged(node, "OmittedTypeArgument") ? Doc.empty : type(node)

// `Dictionary<,>`: omitted arguments print as bare commas.
const typeArgumentList = (nodes: ReadonlyArray<Ast.TypeArgument>): Doc.Doc =>
  Array.every(nodes, Predicate.isTagged("OmittedTypeArgument"))
    ? Doc.text(`<${",".repeat(nodes.length - 1)}>`)
    : list("<", Array.map(nodes, typeArgument), ">")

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
        Predicate.isString(qualified.alias) ? Doc.text(qualified.alias) : Identifier.print(qualified.alias),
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

const printArrayType = (node: Ast.ArrayType): Doc.Doc => {
  const [element, ranks] = arrayParts(node, [])
  return Doc.concat(type(element), Doc.text(Array.map(ranks, rank).join("")))
}

const refKind = (kind: Ast.FunctionPointerRefKind): Doc.Doc => (kind === "none" ? Doc.empty : Doc.text(`${kind} `))

const callingConvention = (node: Ast.FunctionPointerType): Doc.Doc =>
  Match.value(node.callingConvention).pipe(
    Match.when("default", () => Doc.empty),
    Match.when("managed", () => Doc.text(" managed")),
    Match.orElse(() =>
      Doc.concat(
        Doc.text(" unmanaged"),
        Array.isReadonlyArrayNonEmpty(node.unmanagedConventions)
          ? list("[", Array.map(node.unmanagedConventions, Identifier.print), "]")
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
      Array.map(node.parameters, (parameter) => Doc.concat(refKind(parameter.refKind), type(parameter.type))),
      ">"
    )
  )

const tupleType = (node: Ast.TupleType): Doc.Doc =>
  list(
    "(",
    Array.map(node.elements, (element) =>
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
    ArrayType: printArrayType,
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

const attributeArgument = (node: Ast.AttributeArgument): Doc.Doc =>
  Doc.concat(
    node.parameter === undefined ? Doc.empty : Doc.concat(Identifier.print(node.parameter), Doc.text(": ")),
    node.property === undefined ? Doc.empty : Doc.concat(Identifier.print(node.property), Doc.text(" = ")),
    expression(node.expression)
  )

const attribute = (node: Ast.Attribute): Doc.Doc =>
  Doc.concat(
    name(node.name),
    node.arguments === undefined ? Doc.empty : list("(", Array.map(node.arguments, attributeArgument), ")")
  )

/**
 * Prints an attribute list, `[return: NotNull]`.
 *
 * @since 0.0.0
 * @category attributes
 */
export const attributeList = (node: Ast.AttributeList): Doc.Doc =>
  Doc.concat(
    Doc.text("["),
    node.target === undefined ? Doc.empty : Doc.text(`${node.target}: `),
    Doc.join(Array.map(node.attributes, attribute), Doc.text(", ")),
    Doc.text("]")
  )

// Attribute lists on a parameter, or anything else that stays on one line.
const inlineAttributes = (nodes: ReadonlyArray<Ast.AttributeList>): Doc.Doc =>
  Doc.concat(...Array.map(nodes, (node) => Doc.concat(attributeList(node), Doc.text(" "))))

// Attribute lists on a declaration, each on its own line.
const attributeLines = (nodes: ReadonlyArray<Ast.AttributeList>): Doc.Doc =>
  Doc.concat(...Array.map(nodes, (node) => Doc.concat(attributeList(node), Doc.hardline)))

/**
 * Prints a type parameter list, `<T, out TResult>`, or nothing when there
 * are none.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const typeParameterList = (nodes: ReadonlyArray<Ast.TypeParameter>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes)
    ? list(
        "<",
        Array.map(nodes, (node) =>
          Doc.concat(
            inlineAttributes(node.attributes),
            Doc.text(node.variance === "none" ? "" : `${node.variance} `),
            Identifier.print(node.identifier)
          )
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
    Doc.join(Array.map(Array.sort(node.constraints, byRank), constraint), Doc.text(", "))
  )

/**
 * Prints `where` clauses, each on its own indented line after a space or
 * line break, or nothing when there are none.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const constraintClauses = (nodes: ReadonlyArray<Ast.TypeParameterConstraintClause>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes)
    ? Doc.indent(Doc.concat(...Array.map(nodes, (node) => Doc.concat(Doc.line, constraintClause(node)))))
    : Doc.empty

// ---------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------

const parameterModifierOrder: Record<Ast.ParameterModifier, number> = {
  scoped: 0,
  this: 1,
  params: 2,
  ref: 3,
  readonly: 4,
  in: 5,
  out: 6
}

const byParameterModifier = Order.mapInput(
  Order.Number,
  (modifier: Ast.ParameterModifier) => parameterModifierOrder[modifier]
)

const words = (items: ReadonlyArray<string>): Doc.Doc => Doc.concat(...Array.map(items, (item) => Doc.text(`${item} `)))

/**
 * Prints a parameter: `ref int x`, `this string s`, `int count = 0`.
 *
 * @since 0.0.0
 * @category parameters
 */
export const parameter = (node: Ast.Parameter): Doc.Doc =>
  Doc.concat(
    inlineAttributes(node.attributes),
    words(Array.sort(node.modifiers, byParameterModifier)),
    node.type === undefined ? Doc.empty : Doc.concat(type(node.type), Doc.text(" ")),
    Identifier.print(node.identifier),
    node.default === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expression(node.default))
  )

/**
 * Prints a parameter list, `(int a, int b)`.
 *
 * @since 0.0.0
 * @category parameters
 */
export const parameterList = (nodes: ReadonlyArray<Ast.Parameter>): Doc.Doc =>
  list("(", Array.map(nodes, parameter), ")")

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

// Binding strength, tightest first, from the specification's operator table.
const primary = Precedence.make(17, "left")
const unary = Precedence.make(16, "right")
const rangeLevel = Precedence.make(15, "none")
const switchLevel = Precedence.make(14, "left")
const relational = Precedence.make(10, "left")
const conditional = Precedence.make(2, "right")
const assignment = Precedence.make(1, "right")

const binaryLevels: Record<Ast.BinaryOperator, Precedence.Operator> = {
  "*": Precedence.make(13, "left"),
  "/": Precedence.make(13, "left"),
  "%": Precedence.make(13, "left"),
  "+": Precedence.make(12, "left"),
  "-": Precedence.make(12, "left"),
  "<<": Precedence.make(11, "left"),
  ">>": Precedence.make(11, "left"),
  ">>>": Precedence.make(11, "left"),
  "<": relational,
  ">": relational,
  "<=": relational,
  ">=": relational,
  "==": Precedence.make(9, "left"),
  "!=": Precedence.make(9, "left"),
  "&": Precedence.make(8, "left"),
  "^": Precedence.make(7, "left"),
  "|": Precedence.make(6, "left"),
  "&&": Precedence.make(5, "left"),
  "||": Precedence.make(4, "left"),
  "??": Precedence.make(3, "right")
}

const isNegativeNumber = (node: Ast.Expression): boolean =>
  (Predicate.isTagged(node, "IntegerConstant") && node.value.value < 0n) ||
  (Predicate.isTagged(node, "RealConstant") && (node.value.value < 0 || Object.is(node.value.value, -0))) ||
  (Predicate.isTagged(node, "DecimalConstant") && node.value.value < 0n)

const levelOf = (node: Ast.Expression): Precedence.Operator =>
  Match.value(node).pipe(
    Match.tags({
      PrefixUnary: () => unary,
      Cast: () => unary,
      Await: () => unary,
      StackAlloc: () => unary,
      Range: () => rangeLevel,
      SwitchExpression: () => switchLevel,
      With: () => switchLevel,
      Binary: (binary) => binaryLevels[binary.operator],
      As: () => relational,
      IsPattern: () => relational,
      Conditional: () => conditional,
      Assignment: () => assignment,
      Lambda: () => assignment,
      AnonymousMethod: () => assignment,
      ThrowExpression: () => assignment,
      RefExpression: () => assignment
    }),
    Match.orElse((other) => (isNegativeNumber(other) ? unary : primary))
  )

const parenthesized = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// An operand of an operator at `parent`, on `side` of it.
const operand = (node: Ast.Expression, parent: Precedence.Operator, side: Precedence.Side): Doc.Doc =>
  Precedence.needsParens(parent, levelOf(node), side) ? parenthesized(expression(node)) : expression(node)

const isGenericAmbiguous = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "Binary") && node.operator === "<"

// `a < b > (c)` and `f(a < b, c > (d))` read as generic invocations, so a `<`
// comparison next to a `>` one gets parentheses.
const binary = (node: Ast.Binary): Doc.Doc => {
  const level = binaryLevels[node.operator]
  const closes = node.operator === ">" || node.operator === ">>" || node.operator === ">>>"
  const left =
    closes && isGenericAmbiguous(node.left) ? parenthesized(expression(node.left)) : operand(node.left, level, "left")
  // C# allows a throw expression after `??`, but never in parentheses.
  const right =
    node.operator === "??" && Predicate.isTagged(node.right, "ThrowExpression")
      ? expression(node.right)
      : operand(node.right, level, "right")
  return Doc.group(Doc.concat(left, Doc.text(` ${node.operator}`), Doc.indent(Doc.concat(Doc.line, right))))
}

const closesGeneric = (node: Ast.Expression): boolean =>
  Predicate.isTagged(node, "Binary") && (node.operator === ">" || node.operator === ">>" || node.operator === ">>>")

// Elements of a comma-separated list, with a `<` comparison parenthesised
// when a `>` one follows it.
const listElements = (
  nodes: ReadonlyArray<Ast.Expression>,
  print: (node: Ast.Expression) => Doc.Doc
): ReadonlyArray<Doc.Doc> => {
  const hasClose = Array.some(nodes, closesGeneric)
  return Array.map(nodes, (node) =>
    hasClose && isGenericAmbiguous(node) ? parenthesized(expression(node)) : print(node)
  )
}

const argument = (node: Ast.Argument): Doc.Doc =>
  Doc.concat(
    node.name === undefined ? Doc.empty : Doc.concat(Identifier.print(node.name), Doc.text(": ")),
    node.refKind === "none" ? Doc.empty : Doc.text(`${node.refKind} `),
    expression(node.expression)
  )

const argumentList = (open: string, nodes: ReadonlyArray<Ast.Argument>, close: string): Doc.Doc => {
  const hasClose = Array.some(nodes, (node) => closesGeneric(node.expression))
  return list(
    open,
    Array.map(nodes, (node) =>
      hasClose && isGenericAmbiguous(node.expression) && node.name === undefined && node.refKind === "none"
        ? parenthesized(expression(node.expression))
        : argument(node)
    ),
    close
  )
}

// A postfix operand: a receiver, a callee, an indexed expression.
const postfixOperand = (node: Ast.Expression): Doc.Doc => operand(node, primary, "left")

/**
 * Prints a variable designation: `x`, `_`, `(a, (b, _))`.
 *
 * @since 0.0.0
 * @category patterns
 */
export const designation = (node: Ast.Designation): Doc.Doc =>
  Predicate.isString(node)
    ? Doc.text(node)
    : Predicate.isTagged(node, "ParenthesizedDesignation")
      ? list("(", Array.map(node.variables, designation), ")")
      : Identifier.print(node)

const varOrType = (node: "var" | Ast.Type): Doc.Doc => (Predicate.isString(node) ? Doc.text(node) : type(node))

// Braces holding a comma-separated list: on one line when it fits,
// otherwise one item per line with a trailing comma.
const braces = (items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(items)
    ? Doc.group(
        Doc.concat(
          Doc.text("{"),
          Doc.indent(
            Doc.concat(Doc.line, Doc.join(items, Doc.concat(Doc.text(","), Doc.line)), Doc.ifBreak(Doc.text(",")))
          ),
          Doc.line,
          Doc.text("}")
        )
      )
    : Doc.text("{ }")

const initializer = (node: Ast.Initializer): Doc.Doc => braces(listElements(node.expressions, expression))

interface Initialized {
  readonly initializer?: Ast.Initializer
}

const withInitializer = (doc: Doc.Doc, node: Initialized): Doc.Doc =>
  node.initializer === undefined ? doc : Doc.concat(doc, Doc.text(" "), initializer(node.initializer))

const creation = (head: Doc.Doc, node: Initialized & { readonly arguments: ReadonlyArray<Ast.Argument> }): Doc.Doc =>
  withInitializer(
    Doc.concat(
      head,
      node.initializer !== undefined && Array.isReadonlyArrayEmpty(node.arguments)
        ? Doc.empty
        : argumentList("(", node.arguments, ")")
    ),
    node
  )

// `new int[3][]`: the sizes fill the first rank, and the rest follow.
const sizedArray = (array: Ast.ArrayType, sizes: ReadonlyArray<Ast.Expression>): Doc.Doc => {
  if (Array.isReadonlyArrayEmpty(sizes)) {
    return type(array)
  }
  const [element, ranks] = arrayParts(array, [])
  return Doc.concat(
    type(element),
    list("[", Array.map(sizes, expression), "]"),
    Doc.text(Array.map(Array.drop(ranks, 1), rank).join(""))
  )
}

const lambdaModifiers = (modifiers: ReadonlyArray<"async" | "static">): Doc.Doc => words(modifiers)

const isSimpleParameter = (node: Ast.Parameter): boolean =>
  node.type === undefined && Array.isReadonlyArrayEmpty(node.modifiers) && node.default === undefined

// A body after `=>`: a block on the next lines, or an expression.
const arrowBody = (body: Ast.Block | Ast.Expression): Doc.Doc =>
  Predicate.isTagged(body, "Block")
    ? Doc.concat(Doc.text(" =>"), Doc.hardline, block(body))
    : Doc.group(Doc.concat(Doc.text(" =>"), Doc.indent(Doc.concat(Doc.line, expression(body)))))

const lambda = (node: Ast.Lambda): Doc.Doc => {
  const [only] = node.parameters
  const parameters =
    node.parameters.length === 1 && only !== undefined && isSimpleParameter(only) && node.returnType === undefined
      ? Identifier.print(only.identifier)
      : parameterList(node.parameters)
  return Doc.concat(
    lambdaModifiers(node.modifiers),
    node.returnType === undefined ? Doc.empty : Doc.concat(type(node.returnType), Doc.text(" ")),
    parameters,
    arrowBody(node.body)
  )
}

const interpolationExpression = (node: Ast.Expression): Doc.Doc =>
  // A `:` would start the format, and a `,` the alignment.
  levelOf(node).precedence <= conditional.precedence ? parenthesized(expression(node)) : expression(node)

const hole = (node: Ast.Interpolation, braceCount: number): Doc.Doc =>
  Doc.concat(
    Doc.text("{".repeat(braceCount)),
    interpolationExpression(node.expression),
    node.alignment === undefined ? Doc.empty : Doc.concat(Doc.text(","), interpolationExpression(node.alignment)),
    node.format === undefined ? Doc.empty : Doc.text(`:${node.format}`),
    Doc.text("}".repeat(braceCount))
  )

const texts = (node: Ast.InterpolatedString): ReadonlyArray<string> => Array.filter(node.contents, Predicate.isString)

// The literal text with each hole as one character, to decide how a raw
// string must be written.
const rawTemplate = (node: Ast.InterpolatedString): string =>
  Array.map(node.contents, (part) => (Predicate.isString(part) ? part : "x")).join("")

/**
 * The form an interpolated string is actually written in: its preferred
 * form when that can hold its text, otherwise regular.
 *
 * @since 0.0.0
 * @category expressions
 */
export const interpolatedStringForm = (node: Ast.InterpolatedString): Literal.StringForm =>
  Match.value(node.form).pipe(
    Match.when("verbatim", (form) => (Array.every(texts(node), Strings.verbatimWritable) ? form : "regular")),
    Match.when("raw", (form) => (Strings.rawWritable(rawTemplate(node)) ? form : "regular")),
    Match.orElse((form) => form)
  )

const interpolatedString = (node: Ast.InterpolatedString): Doc.Doc =>
  Match.value(interpolatedStringForm(node)).pipe(
    Match.when("raw", () => {
      const text = texts(node).join("")
      const braceCount = Strings.rawBraces(text)
      const quotes = Doc.text(Strings.rawQuotes(text))
      const parts = Array.map(node.contents, (part) =>
        Predicate.isString(part) ? Strings.rawLines(part) : hole(part, braceCount)
      )
      return Doc.concat(
        Doc.text("$".repeat(braceCount)),
        quotes,
        Strings.rawBody(parts, Strings.rawIsMultiLine(rawTemplate(node))),
        quotes
      )
    }),
    Match.when("verbatim", () =>
      Doc.concat(
        Doc.text('$@"'),
        ...Array.map(node.contents, (part) =>
          Predicate.isString(part) ? Doc.text(Strings.verbatim(part, true)) : hole(part, 1)
        ),
        Doc.text('"')
      )
    ),
    Match.orElse(() =>
      Doc.concat(
        Doc.text('$"'),
        ...Array.map(node.contents, (part) =>
          Predicate.isString(part) ? Doc.text(Strings.regular(part, true)) : hole(part, 1)
        ),
        Doc.text('"')
      )
    )
  )

// `(T)-x` reads as a subtraction, `(T)&x` as a bitwise and, `(T)[x]` as an
// element access: an operand that starts with an operator that also has a
// binary form, or with `[`, gets parentheses.
const startsWithBinaryOperator = (node: Ast.Expression): boolean =>
  isNegativeNumber(node) ||
  Predicate.isTagged(node, "CollectionExpression") ||
  (Predicate.isTagged(node, "PrefixUnary") && ["+", "-", "++", "--", "&", "*", "^"].includes(node.operator))

const cast = (node: Ast.Cast): Doc.Doc =>
  Doc.concat(
    parenthesized(type(node.type)),
    startsWithBinaryOperator(node.expression)
      ? parenthesized(expression(node.expression))
      : operand(node.expression, unary, "right")
  )

// `- -x` must not print as `--x`, nor `& &x` as `&&x`.
const prefixUnary = (node: Ast.PrefixUnary): Doc.Doc => {
  const inner = node.operand
  const merges =
    (node.operator === "-" &&
      (isNegativeNumber(inner) || (Predicate.isTagged(inner, "PrefixUnary") && inner.operator.startsWith("-")))) ||
    (node.operator === "+" && Predicate.isTagged(inner, "PrefixUnary") && inner.operator.startsWith("+")) ||
    (node.operator === "&" && Predicate.isTagged(inner, "PrefixUnary") && inner.operator === "&")
  return Doc.concat(Doc.text(node.operator), merges ? parenthesized(expression(inner)) : operand(inner, unary, "right"))
}

const conditionalExpression = (node: Ast.Conditional): Doc.Doc => {
  // `x is T ? a : b` could read `T?` as a nullable type.
  const condition =
    Predicate.isTagged(node.condition, "IsPattern") || Predicate.isTagged(node.condition, "As")
      ? parenthesized(expression(node.condition))
      : operand(node.condition, conditional, "left")
  const whenTrue = Predicate.isTagged(node.whenTrue, "Lambda")
    ? parenthesized(expression(node.whenTrue))
    : expression(node.whenTrue)
  return Doc.group(
    Doc.concat(
      condition,
      Doc.indent(Doc.concat(Doc.line, Doc.text("? "), whenTrue, Doc.line, Doc.text(": "), expression(node.whenFalse)))
    )
  )
}

const switchExpression = (node: Ast.SwitchExpression): Doc.Doc =>
  Doc.concat(
    operand(node.expression, switchLevel, "left"),
    Doc.text(" switch"),
    Doc.hardline,
    Doc.text("{"),
    Doc.indent(
      Doc.concat(
        ...Array.map(node.arms, (arm) =>
          Doc.concat(
            Doc.hardline,
            pattern(arm.pattern),
            arm.whenClause === undefined ? Doc.empty : Doc.concat(Doc.text(" when "), expression(arm.whenClause)),
            Doc.text(" => "),
            expression(arm.expression),
            Doc.text(",")
          )
        )
      )
    ),
    Doc.hardline,
    Doc.text("}")
  )

// `new int[3][0]` would create a jagged array, not index one.
const indexedOperand = (node: Ast.Expression): Doc.Doc =>
  (Predicate.isTagged(node, "ArrayCreation") || Predicate.isTagged(node, "StackAlloc")) &&
  node.initializer === undefined
    ? parenthesized(expression(node))
    : postfixOperand(node)

const keywordCall = (keyword: string, inner: Doc.Doc): Doc.Doc => Doc.concat(Doc.text(keyword), parenthesized(inner))

/**
 * Prints an expression, parenthesising a part wherever precedence or the
 * grammar would otherwise read it differently.
 *
 * @since 0.0.0
 * @category expressions
 */
export const expression = (node: Ast.Expression): Doc.Doc =>
  Match.valueTags(node, {
    CharConstant: Literal.print,
    StringConstant: Literal.print,
    IntegerConstant: Literal.print,
    RealConstant: Literal.print,
    DecimalConstant: Literal.print,
    BooleanConstant: Literal.print,
    NullConstant: Literal.print,
    InterpolatedString: interpolatedString,
    IdentifierName: name,
    GenericName: name,
    AliasQualifiedName: name,
    QualifiedName: name,
    PredefinedType: type,
    ThisExpression: () => Doc.text("this"),
    BaseExpression: () => Doc.text("base"),
    MemberAccess: (access) =>
      Doc.concat(postfixOperand(access.expression), Doc.text(access.operator), name(access.name)),
    Invocation: (invocation) =>
      Doc.concat(postfixOperand(invocation.expression), argumentList("(", invocation.arguments, ")")),
    ElementAccess: (access) =>
      Doc.concat(
        indexedOperand(access.expression),
        Doc.text(access.isConditional ? "?" : ""),
        argumentList("[", access.arguments, "]")
      ),
    PrefixUnary: prefixUnary,
    PostfixUnary: (postfix) => Doc.concat(postfixOperand(postfix.operand), Doc.text(postfix.operator)),
    Binary: binary,
    Assignment: (assign) =>
      Doc.group(
        Doc.concat(
          // The target is any unary expression, as in `*p = 1`.
          operand(assign.left, unary, "right"),
          Doc.text(` ${assign.operator}`),
          Doc.indent(Doc.concat(Doc.line, expression(assign.right)))
        )
      ),
    Conditional: conditionalExpression,
    Cast: cast,
    As: (as) => Doc.concat(operand(as.expression, relational, "left"), Doc.text(" as "), type(as.type)),
    IsPattern: (is) => Doc.concat(operand(is.expression, relational, "left"), Doc.text(" is "), pattern(is.pattern)),
    Parenthesized: (paren) => parenthesized(expression(paren.expression)),
    Tuple: (tuple) => argumentList("(", tuple.arguments, ")"),
    Lambda: lambda,
    AnonymousMethod: (method) =>
      Doc.concat(
        lambdaModifiers(method.modifiers),
        Doc.text("delegate"),
        method.parameters === undefined ? Doc.empty : Doc.concat(Doc.text(" "), parameterList(method.parameters)),
        Doc.hardline,
        block(method.body)
      ),
    Initializer: initializer,
    ObjectCreation: (create) => creation(Doc.concat(Doc.text("new "), type(create.type)), create),
    ImplicitObjectCreation: (create) => creation(Doc.text("new"), create),
    ArrayCreation: (create) =>
      withInitializer(Doc.concat(Doc.text("new "), sizedArray(create.type, create.sizes)), create),
    ImplicitArrayCreation: (create) =>
      Doc.concat(Doc.text(`new${rank(create.dimensions)} `), initializer(create.initializer)),
    CollectionExpression: (collection) =>
      list(
        "[",
        Array.map(collection.elements, (element) =>
          Predicate.isTagged(element, "Spread")
            ? Doc.concat(Doc.text(".."), operand(element.expression, rangeLevel, "right"))
            : expression(element)
        ),
        "]"
      ),
    StackAlloc: (alloc) =>
      withInitializer(
        Doc.concat(
          Doc.text("stackalloc"),
          alloc.type === undefined ? Doc.text("[]") : Doc.concat(Doc.text(" "), sizedArray(alloc.type, alloc.sizes))
        ),
        alloc
      ),
    TypeOf: (typeOf) => keywordCall("typeof", type(typeOf.type)),
    SizeOf: (sizeOf) => keywordCall("sizeof", type(sizeOf.type)),
    NameOf: (nameOf) => keywordCall("nameof", expression(nameOf.expression)),
    Default: (defaultNode) =>
      defaultNode.type === undefined ? Doc.text("default") : keywordCall("default", type(defaultNode.type)),
    CheckedExpression: (checked) => keywordCall(checked.kind, expression(checked.expression)),
    Await: (await_) => Doc.concat(Doc.text("await "), operand(await_.expression, unary, "right")),
    ThrowExpression: (throw_) => Doc.concat(Doc.text("throw "), expression(throw_.expression)),
    RefExpression: (ref) => Doc.concat(Doc.text("ref "), expression(ref.expression)),
    Range: (range) =>
      Doc.concat(
        range.start === undefined ? Doc.empty : operand(range.start, rangeLevel, "left"),
        Doc.text(".."),
        range.end === undefined ? Doc.empty : operand(range.end, rangeLevel, "right")
      ),
    With: (with_) =>
      Doc.concat(operand(with_.expression, switchLevel, "left"), Doc.text(" with "), initializer(with_.initializer)),
    SwitchExpression: switchExpression,
    DeclarationExpression: (declaration) =>
      Doc.concat(varOrType(declaration.type), Doc.text(" "), designation(declaration.designation))
  })

// ---------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------

const patternLevel = (node: Ast.Pattern): number =>
  Match.value(node).pipe(
    Match.tags({
      BinaryPattern: (binaryPattern) => (binaryPattern.operator === "or" ? 1 : 2),
      NotPattern: () => 3
    }),
    Match.orElse(() => 4)
  )

const patternOperand = (node: Ast.Pattern, minimum: number): Doc.Doc =>
  patternLevel(node) < minimum ? parenthesized(pattern(node)) : pattern(node)

// A constant or relational pattern's value: a shift expression or tighter.
const patternValue = (node: Ast.Expression): Doc.Doc => operand(node, relational, "right")

const subpattern = (node: Ast.Subpattern): Doc.Doc =>
  Doc.concat(
    node.name === undefined
      ? Doc.empty
      : Doc.concat(Doc.join(Array.map(node.name, Identifier.print), Doc.text(".")), Doc.text(": ")),
    pattern(node.pattern)
  )

const optionalDesignation = (node: { readonly designation?: Ast.Designation }): Doc.Doc =>
  node.designation === undefined ? Doc.empty : Doc.concat(Doc.text(" "), designation(node.designation))

const recursivePattern = (node: Ast.RecursivePattern): Doc.Doc => {
  const positional = node.positional === undefined ? undefined : list("(", Array.map(node.positional, subpattern), ")")
  // `(p)` alone is a parenthesised pattern: an empty property clause keeps it positional.
  const lonePositional =
    node.type === undefined &&
    node.properties === undefined &&
    node.designation === undefined &&
    node.positional?.length === 1
  const properties =
    node.properties === undefined
      ? lonePositional || (positional === undefined && node.type === undefined)
        ? Doc.text("{ }")
        : undefined
      : braces(Array.map(node.properties, subpattern))
  const head =
    node.type === undefined && positional === undefined
      ? []
      : [Doc.concat(node.type === undefined ? Doc.empty : type(node.type), positional ?? Doc.empty)]
  return Doc.join(
    [
      ...head,
      ...(properties === undefined ? [] : [properties]),
      ...(node.designation === undefined ? [] : [designation(node.designation)])
    ],
    Doc.text(" ")
  )
}

/**
 * Prints a pattern.
 *
 * @since 0.0.0
 * @category patterns
 */
export const pattern = (node: Ast.Pattern): Doc.Doc =>
  Match.valueTags(node, {
    DiscardPattern: () => Doc.text("_"),
    ConstantPattern: (constant) => patternValue(constant.expression),
    TypePattern: (typePattern) => type(typePattern.type),
    DeclarationPattern: (declaration) =>
      Doc.concat(type(declaration.type), Doc.text(" "), designation(declaration.designation)),
    VarPattern: (varPattern) => Doc.concat(Doc.text("var "), designation(varPattern.designation)),
    RelationalPattern: (relationalPattern) =>
      Doc.concat(Doc.text(`${relationalPattern.operator} `), patternValue(relationalPattern.expression)),
    NotPattern: (not) => Doc.concat(Doc.text("not "), patternOperand(not.pattern, 3)),
    BinaryPattern: (binaryPattern) => {
      const level = binaryPattern.operator === "or" ? 1 : 2
      return Doc.concat(
        patternOperand(binaryPattern.left, level),
        Doc.text(` ${binaryPattern.operator} `),
        patternOperand(binaryPattern.right, level + 1)
      )
    },
    ParenthesizedPattern: (paren) => parenthesized(pattern(paren.pattern)),
    RecursivePattern: recursivePattern,
    SlicePattern: (slice) =>
      slice.pattern === undefined ? Doc.text("..") : Doc.concat(Doc.text(".."), patternOperand(slice.pattern, 4)),
    ListPattern: (listPattern) =>
      Doc.concat(list("[", Array.map(listPattern.patterns, pattern), "]"), optionalDesignation(listPattern))
  })

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

const statementList = (statements: ReadonlyArray<Ast.Statement>): Doc.Doc =>
  Doc.join(Array.map(statements, statement), Doc.hardline)

/**
 * Prints a block with its braces on their own lines, or `{ }` when it is
 * empty.
 *
 * @since 0.0.0
 * @category statements
 */
export const block = (node: Ast.Block): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(node.statements)
    ? Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, statementList(node.statements))),
        Doc.hardline,
        Doc.text("}")
      )
    : Doc.text("{ }")

// A statement in an `if`, loop or `using`: a block on the next line, or an
// indented statement.
const embedded = (node: Ast.Statement): Doc.Doc =>
  Predicate.isTagged(node, "Block")
    ? Doc.concat(Doc.hardline, block(node))
    : Doc.indent(Doc.concat(Doc.hardline, statement(node)))

// Whether `node` ends in an `if` with no `else`, which would take an `else`
// printed after it.
const endsInOpenIf = (node: Ast.Statement): boolean =>
  Match.value(node).pipe(
    Match.tags({
      If: (ifNode) => ifNode.else === undefined || endsInOpenIf(ifNode.else),
      While: (loop) => endsInOpenIf(loop.statement),
      For: (loop) => endsInOpenIf(loop.statement),
      ForEach: (loop) => endsInOpenIf(loop.statement),
      Using: (using) => endsInOpenIf(using.statement),
      Lock: (lock) => endsInOpenIf(lock.statement),
      Fixed: (fixed) => endsInOpenIf(fixed.statement),
      Labeled: (labeled) => endsInOpenIf(labeled.statement)
    }),
    Match.orElse(() => false)
  )

const ifStatement = (node: Ast.If): Doc.Doc => {
  const thenBranch =
    node.else !== undefined && endsInOpenIf(node.statement)
      ? new Ast.Block({ statements: [node.statement] })
      : node.statement
  return Doc.concat(
    Doc.text("if "),
    parenthesized(expression(node.condition)),
    embedded(thenBranch),
    node.else === undefined
      ? Doc.empty
      : Doc.concat(
          Doc.hardline,
          Doc.text("else"),
          Predicate.isTagged(node.else, "If") ? Doc.concat(Doc.text(" "), ifStatement(node.else)) : embedded(node.else)
        )
  )
}

const switchLabel = (node: Ast.SwitchLabel): Doc.Doc =>
  node.pattern === undefined
    ? Doc.text("default:")
    : Doc.concat(
        Doc.text("case "),
        pattern(node.pattern),
        node.whenClause === undefined ? Doc.empty : Doc.concat(Doc.text(" when "), expression(node.whenClause)),
        Doc.text(":")
      )

const switchStatement = (node: Ast.Switch): Doc.Doc =>
  Doc.concat(
    Doc.text("switch "),
    parenthesized(expression(node.expression)),
    Doc.hardline,
    Doc.text("{"),
    Doc.indent(
      Doc.concat(
        ...Array.map(node.sections, (section) =>
          Doc.concat(
            Doc.hardline,
            Doc.join(Array.map(section.labels, switchLabel), Doc.hardline),
            Doc.indent(Doc.concat(Doc.hardline, statementList(section.statements)))
          )
        )
      )
    ),
    Doc.hardline,
    Doc.text("}")
  )

const variableDeclaration = (node: Ast.VariableDeclaration): Doc.Doc =>
  Doc.concat(
    varOrType(node.type),
    Doc.text(" "),
    Doc.join(
      Array.map(node.variables, (variable) =>
        variable.initializer === undefined
          ? Identifier.print(variable.identifier)
          : Doc.group(
              Doc.concat(
                Identifier.print(variable.identifier),
                Doc.text(" ="),
                Doc.indent(Doc.concat(Doc.line, expression(variable.initializer)))
              )
            )
      ),
      Doc.text(", ")
    )
  )

const forStatement = (node: Ast.For): Doc.Doc => {
  const init =
    node.initializer === undefined
      ? Doc.empty
      : Schema.is(Ast.VariableDeclaration)(node.initializer)
        ? variableDeclaration(node.initializer)
        : Doc.join(Array.map(node.initializer, expression), Doc.text(", "))
  return Doc.concat(
    Doc.text("for ("),
    init,
    Doc.text(";"),
    node.condition === undefined ? Doc.empty : Doc.concat(Doc.text(" "), expression(node.condition)),
    Doc.text(";"),
    Array.isReadonlyArrayNonEmpty(node.incrementors)
      ? Doc.concat(Doc.text(" "), Doc.join(Array.map(node.incrementors, expression), Doc.text(", ")))
      : Doc.empty,
    Doc.text(")"),
    embedded(node.statement)
  )
}

const catchClause = (node: Ast.Catch): Doc.Doc =>
  Doc.concat(
    Doc.text("catch"),
    node.type === undefined
      ? Doc.empty
      : Doc.concat(
          Doc.text(" ("),
          type(node.type),
          node.identifier === undefined ? Doc.empty : Doc.concat(Doc.text(" "), Identifier.print(node.identifier)),
          Doc.text(")")
        ),
    node.filter === undefined ? Doc.empty : Doc.concat(Doc.text(" when "), parenthesized(expression(node.filter))),
    Doc.hardline,
    block(node.block)
  )

const gotoTarget = (target: Ast.Goto["target"]): Doc.Doc =>
  Predicate.isString(target)
    ? Doc.text(target)
    : Predicate.isTagged(target, "Identifier")
      ? Identifier.print(target)
      : Doc.concat(Doc.text("case "), expression(target.case))

const localFunctionModifierOrder = ["static", "extern", "unsafe", "async"] as const

/**
 * Prints a local function.
 *
 * @since 0.0.0
 * @category statements
 */
export const localFunction = (node: Ast.LocalFunction): Doc.Doc =>
  Doc.concat(
    words(Array.filter(localFunctionModifierOrder, (modifier) => node.modifiers.includes(modifier))),
    type(node.returnType),
    Doc.text(" "),
    Identifier.print(node.identifier),
    typeParameterList(node.typeParameters),
    parameterList(node.parameters),
    constraintClauses(node.constraints),
    Predicate.isTagged(node.body, "Block")
      ? Doc.concat(Doc.hardline, block(node.body))
      : Doc.concat(arrowBody(node.body), Doc.text(";"))
  )

const semicolon = (doc: Doc.Doc): Doc.Doc => Doc.concat(doc, Doc.text(";"))

const keywordWith = (keyword: string, node: { readonly expression?: Ast.Expression }): Doc.Doc =>
  semicolon(
    node.expression === undefined ? Doc.text(keyword) : Doc.concat(Doc.text(`${keyword} `), expression(node.expression))
  )

/**
 * Prints a statement.
 *
 * @since 0.0.0
 * @category statements
 */
export const statement = (node: Ast.Statement): Doc.Doc => Comment.withTrivia(statementBody(node), node)

const statementBody = (node: Ast.Statement): Doc.Doc =>
  Match.valueTags(node, {
    Block: block,
    LocalDeclaration: (local) =>
      semicolon(
        Doc.concat(
          local.kind === "plain" ? Doc.empty : Doc.text(`${local.kind} `),
          variableDeclaration(local.declaration)
        )
      ),
    ExpressionStatement: (statementNode) => semicolon(expression(statementNode.expression)),
    EmptyStatement: () => Doc.text(";"),
    If: ifStatement,
    Switch: switchStatement,
    While: (loop) =>
      Doc.concat(Doc.text("while "), parenthesized(expression(loop.condition)), embedded(loop.statement)),
    Do: (loop) =>
      Doc.concat(
        Doc.text("do"),
        embedded(loop.statement),
        Doc.hardline,
        Doc.text("while "),
        parenthesized(expression(loop.condition)),
        Doc.text(";")
      ),
    For: forStatement,
    ForEach: (loop) =>
      Doc.concat(
        Doc.text(loop.isAwait ? "await foreach (" : "foreach ("),
        varOrType(loop.type),
        Doc.text(" "),
        designation(loop.designation),
        Doc.text(" in "),
        expression(loop.expression),
        Doc.text(")"),
        embedded(loop.statement)
      ),
    Break: () => Doc.text("break;"),
    Continue: () => Doc.text("continue;"),
    Return: (returnNode) => keywordWith("return", returnNode),
    Throw: (throwNode) => keywordWith("throw", throwNode),
    Goto: (goto) => semicolon(Doc.concat(Doc.text("goto "), gotoTarget(goto.target))),
    Yield: (yieldNode) =>
      yieldNode.expression === undefined ? Doc.text("yield break;") : keywordWith("yield return", yieldNode),
    Try: (tryNode) =>
      Doc.concat(
        Doc.text("try"),
        Doc.hardline,
        block(tryNode.block),
        ...Array.map(tryNode.catches, (catchNode) => Doc.concat(Doc.hardline, catchClause(catchNode))),
        tryNode.finally === undefined
          ? Doc.empty
          : Doc.concat(Doc.hardline, Doc.text("finally"), Doc.hardline, block(tryNode.finally))
      ),
    Using: (using) =>
      Doc.concat(
        Doc.text(using.isAwait ? "await using (" : "using ("),
        Schema.is(Ast.VariableDeclaration)(using.resource)
          ? variableDeclaration(using.resource)
          : expression(using.resource),
        Doc.text(")"),
        embedded(using.statement)
      ),
    Lock: (lock) => Doc.concat(Doc.text("lock "), parenthesized(expression(lock.expression)), embedded(lock.statement)),
    Fixed: (fixed) =>
      Doc.concat(Doc.text("fixed "), parenthesized(variableDeclaration(fixed.declaration)), embedded(fixed.statement)),
    KeywordBlock: (keywordBlock) => Doc.concat(Doc.text(keywordBlock.keyword), Doc.hardline, block(keywordBlock.block)),
    Labeled: (labeled) =>
      Doc.concat(Identifier.print(labeled.identifier), Doc.text(":"), Doc.hardline, statement(labeled.statement)),
    LocalFunction: localFunction
  })

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

const modifierRank = (modifier: Ast.Modifier): number => Ast.Modifier.literals.indexOf(modifier)

const modifiers = (nodes: ReadonlyArray<Ast.Modifier>): Doc.Doc =>
  words(Array.sort(nodes, Order.mapInput(Order.Number, modifierRank)))

// Attributes on their own lines, then modifiers.
const memberHead = (node: {
  readonly attributes: ReadonlyArray<Ast.AttributeList>
  readonly modifiers: ReadonlyArray<Ast.Modifier>
}): Doc.Doc => Doc.concat(attributeLines(node.attributes), modifiers(node.modifiers))

// `{`, the items on their own lines, `}`, starting on a new line.
const bracedLines = (items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(items)
    ? Doc.concat(
        Doc.hardline,
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(items, Doc.hardline))),
        Doc.hardline,
        Doc.text("}")
      )
    : Doc.concat(Doc.hardline, Doc.text("{ }"))

// A body after a signature: `;` when there is none.
const body = (node: { readonly body?: Ast.Body }): Doc.Doc =>
  node.body === undefined
    ? Doc.text(";")
    : Predicate.isTagged(node.body, "Block")
      ? Doc.concat(Doc.hardline, block(node.body))
      : Doc.concat(arrowBody(node.body), Doc.text(";"))

const explicitInterface = (node: { readonly explicitInterface?: Ast.Name }): Doc.Doc =>
  node.explicitInterface === undefined ? Doc.empty : Doc.concat(name(node.explicitInterface), Doc.text("."))

const argumentsOf = (nodes: ReadonlyArray<Ast.Argument>): Doc.Doc => argumentList("(", nodes, ")")

const baseList = (nodes: ReadonlyArray<Ast.BaseType>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes)
    ? Doc.concat(
        Doc.text(" : "),
        Doc.join(
          Array.map(nodes, (node) =>
            Doc.concat(type(node.type), node.arguments === undefined ? Doc.empty : argumentsOf(node.arguments))
          ),
          Doc.text(", ")
        )
      )
    : Doc.empty

const isAutoAccessor = (node: Ast.Accessor): boolean =>
  node.body === undefined && Array.isReadonlyArrayEmpty(node.attributes) && node.trivia === undefined

const accessor = (node: Ast.Accessor): Doc.Doc =>
  Comment.withTrivia(Doc.concat(memberHead(node), Doc.text(node.kind), body(node)), node)

// `{ get; set; }` on the signature's line when every accessor is automatic,
// otherwise a block of accessors.
const accessorList = (nodes: ReadonlyArray<Ast.Accessor>): Doc.Doc =>
  Array.every(nodes, isAutoAccessor)
    ? Doc.concat(Doc.text(" { "), Doc.join(Array.map(nodes, accessor), Doc.text(" ")), Doc.text(" }"))
    : bracedLines(Array.map(nodes, accessor))

// A property or indexer: accessors (with an initializer) or an expression body.
const propertyBody = (node: {
  readonly accessors?: ReadonlyArray<Ast.Accessor>
  readonly expressionBody?: Ast.Expression
  readonly initializer?: Ast.Expression
}): Doc.Doc =>
  Doc.concat(
    node.accessors === undefined ? Doc.empty : accessorList(node.accessors),
    node.expressionBody === undefined ? Doc.empty : Doc.concat(arrowBody(node.expressionBody), Doc.text(";")),
    node.initializer === undefined
      ? Doc.empty
      : Doc.concat(Doc.text(" = "), expression(node.initializer), Doc.text(";"))
  )

const enumMember = (node: Ast.EnumMember): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      attributeLines(node.attributes),
      Identifier.print(node.identifier),
      node.value === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expression(node.value))
    ),
    node
  )

// Fields and field-like events sit together; every other member gets a
// blank line around it.
const isFieldLike = (node: Ast.Member): boolean =>
  Predicate.isTagged(node, "FieldDeclaration") || Predicate.isTagged(node, "EventFieldDeclaration")

/**
 * Prints members one after another, with a blank line between them except
 * between consecutive fields.
 *
 * @since 0.0.0
 * @category declarations
 */
export const members = (nodes: ReadonlyArray<Ast.Member>): Doc.Doc =>
  Doc.concat(
    ...Array.map(nodes, (node, index) => {
      const previous = nodes[index - 1]
      const separator =
        previous === undefined
          ? Doc.empty
          : isFieldLike(previous) && isFieldLike(node)
            ? Doc.hardline
            : Doc.concat(Doc.hardline, Doc.hardline)
      return Doc.concat(separator, member(node))
    })
  )

const memberBlock = (nodes: ReadonlyArray<Ast.Member>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes) ? bracedLines([members(nodes)]) : bracedLines([])

const typeDeclaration = (node: Ast.TypeDeclaration): Doc.Doc =>
  Doc.concat(
    memberHead(node),
    Doc.text(`${node.kind} `),
    Identifier.print(node.identifier),
    typeParameterList(node.typeParameters),
    node.parameters === undefined ? Doc.empty : parameterList(node.parameters),
    baseList(node.baseList),
    constraintClauses(node.constraints),
    node.members === undefined ? Doc.text(";") : memberBlock(node.members)
  )

const usings = (
  externs: ReadonlyArray<Ast.ExternAlias>,
  directives: ReadonlyArray<Ast.UsingDirective>
): ReadonlyArray<Doc.Doc> => {
  const ordered = [
    ...Array.filter(directives, (node) => node.isGlobal),
    ...Array.filter(directives, (node) => !node.isGlobal)
  ]
  return [...Array.map(externs, externAlias), ...Array.map(ordered, usingDirective)]
}

const externAlias = (node: Ast.ExternAlias): Doc.Doc =>
  Comment.withTrivia(Doc.concat(Doc.text("extern alias "), Identifier.print(node.identifier), Doc.text(";")), node)

/**
 * Prints a `using` directive.
 *
 * @since 0.0.0
 * @category compilation units
 */
export const usingDirective = (node: Ast.UsingDirective): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      Doc.text(node.isGlobal ? "global using " : "using "),
      Doc.text(node.isStatic ? "static " : ""),
      node.alias === undefined ? Doc.empty : Doc.concat(Identifier.print(node.alias), Doc.text(" = ")),
      type(node.target),
      Doc.text(";")
    ),
    node
  )

// Sections of a file or namespace body, a blank line apart.
const sections = (parts: ReadonlyArray<ReadonlyArray<Doc.Doc>>): Doc.Doc =>
  Doc.join(
    Array.map(
      Array.filter(parts, (part) => Array.isReadonlyArrayNonEmpty(part)),
      (part) => Doc.join(part, Doc.hardline)
    ),
    Doc.concat(Doc.hardline, Doc.hardline)
  )

const namespaceDeclaration = (node: Ast.NamespaceDeclaration): Doc.Doc => {
  const inside = [
    usings(node.externs, node.usings),
    Array.isReadonlyArrayNonEmpty(node.members) ? [members(node.members)] : []
  ]
  const hasContent = Array.some(inside, Array.isReadonlyArrayNonEmpty)
  return Doc.concat(
    Doc.text("namespace "),
    name(node.name),
    hasContent ? bracedLines([sections(inside)]) : bracedLines([])
  )
}

const operatorToken = (node: { readonly isChecked: boolean }): string =>
  node.isChecked ? "operator checked " : "operator "

/**
 * Prints a member declaration, with its comments.
 *
 * @since 0.0.0
 * @category declarations
 */
export const member = (node: Ast.Member): Doc.Doc =>
  Comment.withTrivia(
    Match.valueTags(node, {
      TypeDeclaration: typeDeclaration,
      EnumDeclaration: (enumNode) =>
        Doc.concat(
          memberHead(enumNode),
          Doc.text("enum "),
          Identifier.print(enumNode.identifier),
          enumNode.baseType === undefined ? Doc.empty : Doc.concat(Doc.text(" : "), type(enumNode.baseType)),
          bracedLines(Array.map(enumNode.members, (entry) => Doc.concat(enumMember(entry), Doc.text(","))))
        ),
      DelegateDeclaration: (delegate) =>
        Doc.concat(
          memberHead(delegate),
          Doc.text("delegate "),
          type(delegate.returnType),
          Doc.text(" "),
          Identifier.print(delegate.identifier),
          typeParameterList(delegate.typeParameters),
          parameterList(delegate.parameters),
          constraintClauses(delegate.constraints),
          Doc.text(";")
        ),
      MethodDeclaration: (method) =>
        Doc.concat(
          memberHead(method),
          type(method.returnType),
          Doc.text(" "),
          explicitInterface(method),
          Identifier.print(method.identifier),
          typeParameterList(method.typeParameters),
          parameterList(method.parameters),
          constraintClauses(method.constraints),
          body(method)
        ),
      ConstructorDeclaration: (constructor) =>
        Doc.concat(
          memberHead(constructor),
          Doc.group(
            Doc.concat(
              Identifier.print(constructor.identifier),
              parameterList(constructor.parameters),
              constructor.initializer === undefined
                ? Doc.empty
                : Doc.indent(
                    Doc.concat(
                      Doc.line,
                      Doc.text(`: ${constructor.initializer.kind}`),
                      argumentsOf(constructor.initializer.arguments)
                    )
                  )
            )
          ),
          body(constructor)
        ),
      DestructorDeclaration: (destructor) =>
        Doc.concat(
          memberHead(destructor),
          Doc.text("~"),
          Identifier.print(destructor.identifier),
          Doc.text("()"),
          body(destructor)
        ),
      FieldDeclaration: (field) => Doc.concat(memberHead(field), variableDeclaration(field.declaration), Doc.text(";")),
      EventFieldDeclaration: (event) =>
        Doc.concat(memberHead(event), Doc.text("event "), variableDeclaration(event.declaration), Doc.text(";")),
      PropertyDeclaration: (property) =>
        Doc.concat(
          memberHead(property),
          type(property.type),
          Doc.text(" "),
          explicitInterface(property),
          Identifier.print(property.identifier),
          propertyBody(property)
        ),
      IndexerDeclaration: (indexer) =>
        Doc.concat(
          memberHead(indexer),
          type(indexer.type),
          Doc.text(" "),
          explicitInterface(indexer),
          Doc.text("this"),
          list("[", Array.map(indexer.parameters, parameter), "]"),
          propertyBody(indexer)
        ),
      EventDeclaration: (event) =>
        Doc.concat(
          memberHead(event),
          Doc.text("event "),
          type(event.type),
          Doc.text(" "),
          explicitInterface(event),
          Identifier.print(event.identifier),
          bracedLines(Array.map(event.accessors, accessor))
        ),
      OperatorDeclaration: (operator) =>
        Doc.concat(
          memberHead(operator),
          type(operator.returnType),
          Doc.text(" "),
          explicitInterface(operator),
          Doc.text(`${operatorToken(operator)}${operator.operator}`),
          parameterList(operator.parameters),
          body(operator)
        ),
      ConversionOperatorDeclaration: (conversion) =>
        Doc.concat(
          memberHead(conversion),
          Doc.text(`${conversion.kind} `),
          explicitInterface(conversion),
          Doc.text(operatorToken(conversion)),
          type(conversion.type),
          parameterList(conversion.parameters),
          body(conversion)
        ),
      ExtensionBlockDeclaration: (extension) =>
        Doc.concat(
          attributeLines(extension.attributes),
          Doc.text("extension"),
          typeParameterList(extension.typeParameters),
          Doc.text("("),
          words(Array.sort(extension.receiverModifiers, byParameterModifier)),
          type(extension.receiverType),
          extension.receiver === undefined
            ? Doc.empty
            : Doc.concat(Doc.text(" "), Identifier.print(extension.receiver)),
          Doc.text(")"),
          constraintClauses(extension.constraints),
          memberBlock(extension.members)
        ),
      NamespaceDeclaration: namespaceDeclaration
    }),
    node
  )

/**
 * Prints a whole file.
 *
 * @since 0.0.0
 * @category compilation units
 */
export const compilationUnit = (node: Ast.CompilationUnit): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      sections([
        node.nullable === undefined ? [] : [Doc.text(`#nullable ${node.nullable}`)],
        usings(node.externs, node.usings),
        Array.map(node.attributes, attributeList),
        Array.isReadonlyArrayNonEmpty(node.statements) ? [statementList(node.statements)] : [],
        node.namespace === undefined ? [] : [Doc.concat(Doc.text("namespace "), name(node.namespace), Doc.text(";"))],
        Array.isReadonlyArrayNonEmpty(node.members) ? [members(node.members)] : []
      ]),
      Doc.hardline
    ),
    node
  )
