/**
 * Prints C# syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made, and parentheses go in wherever the grammar needs them.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as Order from "effect/Order"
import * as P from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as Ast from "./Ast.ts"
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

const printArrayType = (node: Ast.ArrayType): Doc.Doc => {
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

const words = (items: ReadonlyArray<string>): Doc.Doc => Doc.concat(...Arr.map(items, (item) => Doc.text(`${item} `)))

/**
 * Prints a parameter: `ref int x`, `this string s`, `int count = 0`.
 *
 * @since 0.0.0
 * @category parameters
 */
export const parameter = (node: Ast.Parameter): Doc.Doc =>
  Doc.concat(
    words(Arr.sort(node.modifiers, byParameterModifier)),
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
export const parameterList = (nodes: ReadonlyArray<Ast.Parameter>): Doc.Doc => list("(", Arr.map(nodes, parameter), ")")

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
  (P.isTagged(node, "IntegerConstant") && node.value.value < 0n) ||
  (P.isTagged(node, "RealConstant") && (node.value.value < 0 || Object.is(node.value.value, -0))) ||
  (P.isTagged(node, "DecimalConstant") && node.value.value < 0n)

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

const isGenericAmbiguous = (node: Ast.Expression): boolean => P.isTagged(node, "Binary") && node.operator === "<"

// `a < b > (c)` and `f(a < b, c > (d))` read as generic invocations, so a `<`
// comparison next to a `>` one gets parentheses.
const binary = (node: Ast.Binary): Doc.Doc => {
  const level = binaryLevels[node.operator]
  const closes = node.operator === ">" || node.operator === ">>" || node.operator === ">>>"
  const left =
    closes && isGenericAmbiguous(node.left) ? parenthesized(expression(node.left)) : operand(node.left, level, "left")
  // C# allows a throw expression after `??`, but never in parentheses.
  const right =
    node.operator === "??" && P.isTagged(node.right, "ThrowExpression")
      ? expression(node.right)
      : operand(node.right, level, "right")
  return Doc.group(Doc.concat(left, Doc.text(` ${node.operator}`), Doc.indent(Doc.concat(Doc.line, right))))
}

const closesGeneric = (node: Ast.Expression): boolean =>
  P.isTagged(node, "Binary") && (node.operator === ">" || node.operator === ">>" || node.operator === ">>>")

// Elements of a comma-separated list, with a `<` comparison parenthesised
// when a `>` one follows it.
const listElements = (
  nodes: ReadonlyArray<Ast.Expression>,
  print: (node: Ast.Expression) => Doc.Doc
): ReadonlyArray<Doc.Doc> => {
  const hasClose = Arr.some(nodes, closesGeneric)
  return Arr.map(nodes, (node) =>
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
  const hasClose = Arr.some(nodes, (node) => closesGeneric(node.expression))
  return list(
    open,
    Arr.map(nodes, (node) =>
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
  P.isString(node)
    ? Doc.text(node)
    : P.isTagged(node, "ParenthesizedDesignation")
      ? list("(", Arr.map(node.variables, designation), ")")
      : Identifier.print(node)

const varOrType = (node: "var" | Ast.Type): Doc.Doc => (P.isString(node) ? Doc.text(node) : type(node))

// Braces holding a comma-separated list: on one line when it fits,
// otherwise one item per line with a trailing comma.
const braces = (items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(items)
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
      node.initializer !== undefined && Arr.isReadonlyArrayEmpty(node.arguments)
        ? Doc.empty
        : argumentList("(", node.arguments, ")")
    ),
    node
  )

// `new int[3][]`: the sizes fill the first rank, and the rest follow.
const sizedArray = (array: Ast.ArrayType, sizes: ReadonlyArray<Ast.Expression>): Doc.Doc => {
  if (Arr.isReadonlyArrayEmpty(sizes)) {
    return type(array)
  }
  const [element, ranks] = arrayParts(array, [])
  return Doc.concat(
    type(element),
    list("[", Arr.map(sizes, expression), "]"),
    Doc.text(Arr.map(Arr.drop(ranks, 1), rank).join(""))
  )
}

const lambdaModifiers = (modifiers: ReadonlyArray<"async" | "static">): Doc.Doc => words(modifiers)

const isSimpleParameter = (node: Ast.Parameter): boolean =>
  node.type === undefined && Arr.isReadonlyArrayEmpty(node.modifiers) && node.default === undefined

// A body after `=>`: a block on the next lines, or an expression.
const arrowBody = (body: Ast.Block | Ast.Expression): Doc.Doc =>
  P.isTagged(body, "Block")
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

const texts = (node: Ast.InterpolatedString): ReadonlyArray<string> => Arr.filter(node.contents, P.isString)

// The literal text with each hole as one character, to decide how a raw
// string must be written.
const rawTemplate = (node: Ast.InterpolatedString): string =>
  Arr.map(node.contents, (part) => (P.isString(part) ? part : "x")).join("")

/**
 * The form an interpolated string is actually written in: its preferred
 * form when that can hold its text, otherwise regular.
 *
 * @since 0.0.0
 * @category expressions
 */
export const interpolatedStringForm = (node: Ast.InterpolatedString): Literal.StringForm =>
  Match.value(node.form).pipe(
    Match.when("verbatim", (form) => (Arr.every(texts(node), Strings.verbatimWritable) ? form : "regular")),
    Match.when("raw", (form) => (Strings.rawWritable(rawTemplate(node)) ? form : "regular")),
    Match.orElse((form) => form)
  )

const interpolatedString = (node: Ast.InterpolatedString): Doc.Doc =>
  Match.value(interpolatedStringForm(node)).pipe(
    Match.when("raw", () => {
      const text = texts(node).join("")
      const braceCount = Strings.rawBraces(text)
      const quotes = Doc.text(Strings.rawQuotes(text))
      const parts = Arr.map(node.contents, (part) =>
        P.isString(part) ? Strings.rawLines(part) : hole(part, braceCount)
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
        ...Arr.map(node.contents, (part) =>
          P.isString(part) ? Doc.text(Strings.verbatim(part, true)) : hole(part, 1)
        ),
        Doc.text('"')
      )
    ),
    Match.orElse(() =>
      Doc.concat(
        Doc.text('$"'),
        ...Arr.map(node.contents, (part) => (P.isString(part) ? Doc.text(Strings.regular(part, true)) : hole(part, 1))),
        Doc.text('"')
      )
    )
  )

// `(T)-x` reads as a subtraction, `(T)&x` as a bitwise and: an operand that
// starts with an operator that also has a binary form gets parentheses.
const startsWithBinaryOperator = (node: Ast.Expression): boolean =>
  isNegativeNumber(node) ||
  (P.isTagged(node, "PrefixUnary") && ["+", "-", "++", "--", "&", "*", "^"].includes(node.operator))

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
      (isNegativeNumber(inner) || (P.isTagged(inner, "PrefixUnary") && inner.operator.startsWith("-")))) ||
    (node.operator === "+" && P.isTagged(inner, "PrefixUnary") && inner.operator.startsWith("+")) ||
    (node.operator === "&" && P.isTagged(inner, "PrefixUnary") && inner.operator === "&")
  return Doc.concat(Doc.text(node.operator), merges ? parenthesized(expression(inner)) : operand(inner, unary, "right"))
}

const conditionalExpression = (node: Ast.Conditional): Doc.Doc => {
  // `x is T ? a : b` could read `T?` as a nullable type.
  const condition =
    P.isTagged(node.condition, "IsPattern") || P.isTagged(node.condition, "As")
      ? parenthesized(expression(node.condition))
      : operand(node.condition, conditional, "left")
  const whenTrue = P.isTagged(node.whenTrue, "Lambda")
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
        ...Arr.map(node.arms, (arm) =>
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
  (P.isTagged(node, "ArrayCreation") || P.isTagged(node, "StackAlloc")) && node.initializer === undefined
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
        Arr.map(collection.elements, (element) =>
          P.isTagged(element, "Spread")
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
      : Doc.concat(Doc.join(Arr.map(node.name, Identifier.print), Doc.text(".")), Doc.text(": ")),
    pattern(node.pattern)
  )

const optionalDesignation = (node: { readonly designation?: Ast.Designation }): Doc.Doc =>
  node.designation === undefined ? Doc.empty : Doc.concat(Doc.text(" "), designation(node.designation))

const recursivePattern = (node: Ast.RecursivePattern): Doc.Doc => {
  const positional = node.positional === undefined ? undefined : list("(", Arr.map(node.positional, subpattern), ")")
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
      : braces(Arr.map(node.properties, subpattern))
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
      Doc.concat(list("[", Arr.map(listPattern.patterns, pattern), "]"), optionalDesignation(listPattern))
  })

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

const statementList = (statements: ReadonlyArray<Ast.Statement>): Doc.Doc =>
  Doc.join(Arr.map(statements, statement), Doc.hardline)

/**
 * Prints a block with its braces on their own lines, or `{ }` when it is
 * empty.
 *
 * @since 0.0.0
 * @category statements
 */
export const block = (node: Ast.Block): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(node.statements)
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
  P.isTagged(node, "Block")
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
          P.isTagged(node.else, "If") ? Doc.concat(Doc.text(" "), ifStatement(node.else)) : embedded(node.else)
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
        ...Arr.map(node.sections, (section) =>
          Doc.concat(
            Doc.hardline,
            Doc.join(Arr.map(section.labels, switchLabel), Doc.hardline),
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
      Arr.map(node.variables, (variable) =>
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
        : Doc.join(Arr.map(node.initializer, expression), Doc.text(", "))
  return Doc.concat(
    Doc.text("for ("),
    init,
    Doc.text(";"),
    node.condition === undefined ? Doc.empty : Doc.concat(Doc.text(" "), expression(node.condition)),
    Doc.text(";"),
    Arr.isReadonlyArrayNonEmpty(node.incrementors)
      ? Doc.concat(Doc.text(" "), Doc.join(Arr.map(node.incrementors, expression), Doc.text(", ")))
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
  P.isString(target)
    ? Doc.text(target)
    : P.isTagged(target, "Identifier")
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
    words(Arr.filter(localFunctionModifierOrder, (modifier) => node.modifiers.includes(modifier))),
    type(node.returnType),
    Doc.text(" "),
    Identifier.print(node.identifier),
    typeParameterList(node.typeParameters),
    parameterList(node.parameters),
    constraintClauses(node.constraints),
    P.isTagged(node.body, "Block")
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
export const statement = (node: Ast.Statement): Doc.Doc =>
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
        ...Arr.map(tryNode.catches, (catchNode) => Doc.concat(Doc.hardline, catchClause(catchNode))),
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
