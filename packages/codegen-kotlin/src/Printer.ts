/**
 * Prints Kotlin syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made, and parentheses go in wherever the grammar needs them.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as CoreLiteral from "@thomasfosterau/effect-codegen/Literal"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Ast from "./Ast.ts"
import * as Comment from "./Comment.ts"
import * as Identifier from "./Identifier.ts"
import * as Literal from "./Literal.ts"

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/**
 * A delimited, comma-separated list that stays on one line when it fits and
 * otherwise puts each item on its own line with a trailing comma.
 */
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(items)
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
export const annotation = (node: Ast.Annotation): Doc.Doc => annotationFor(Option.fromUndefinedOr(node.target), node)

const annotationFor = (target: Option.Option<Ast.AnnotationTarget>, node: Ast.Annotation): Doc.Doc =>
  Doc.concat(
    Doc.text(Option.match(target, { onNone: () => "@", onSome: (name) => `@${name}:` })),
    userType(node.type),
    Array.isReadonlyArrayNonEmpty(node.arguments) ? list("(", Array.map(node.arguments, valueArgument), ")") : Doc.empty
  )

const annotations = (nodes: ReadonlyArray<Ast.Annotation>): Doc.Doc =>
  Doc.concat(...Array.map(nodes, (node) => Doc.concat(annotation(node), Doc.text(" "))))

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
  Array.isReadonlyArrayNonEmpty(nodes) ? list("<", Array.map(nodes, typeArgument), ">") : Doc.empty

const userType = (node: Ast.UserType): Doc.Doc =>
  Doc.join(
    Array.map(node.segments, (segment) =>
      Doc.concat(Identifier.print(segment.name), typeArguments(segment.typeArguments))
    ),
    Doc.text(".")
  )

const parenthesized = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// A function, annotated or definitely non-nullable type can't be followed by
// `?` or `.`: the suffix would bind to its last part, or not parse.
const needsParensBeforeSuffix = (node: Ast.Type): boolean =>
  Predicate.isTagged(node, "FunctionType") ||
  Predicate.isTagged(node, "AnnotatedType") ||
  Predicate.isTagged(node, "DefinitelyNonNullableType")

const operand = (node: Ast.Type): Doc.Doc => (needsParensBeforeSuffix(node) ? parenthesized(type(node)) : type(node))

const functionTypeParameter = (node: Ast.FunctionTypeParameter): Doc.Doc =>
  node.name === undefined ? type(node.type) : Doc.concat(Identifier.print(node.name), Doc.text(": "), type(node.type))

const functionType = (node: Ast.FunctionType): Doc.Doc =>
  Doc.concat(
    node.isSuspend ? Doc.text("suspend ") : Doc.empty,
    node.receiver === undefined ? Doc.empty : Doc.concat(operand(node.receiver), Doc.text(".")),
    list("(", Array.map(node.parameters, functionTypeParameter), ")"),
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
  Array.isReadonlyArrayNonEmpty(nodes) ? list("<", Array.map(nodes, typeParameter), ">") : Doc.empty

/**
 * Prints a `where` clause, starting with a space, or nothing when there are
 * no constraints. A long clause breaks after `where`, one constraint per line.
 *
 * @since 0.0.0
 * @category type parameters
 */
export const typeConstraints = (nodes: ReadonlyArray<Ast.TypeConstraint>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes)
    ? Doc.group(
        Doc.concat(
          Doc.text(" where"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.join(
                Array.map(nodes, (node) =>
                  Doc.concat(annotations(node.annotations), Identifier.print(node.name), bound(node))
                ),
                Doc.concat(Doc.text(","), Doc.line)
              )
            )
          )
        )
      )
    : Doc.empty

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

// Binding strength, tightest first, from the specification's grammar.
const postfix = Precedence.make(16, "left")
const prefix = Precedence.make(15, "right")
const asLevel = Precedence.make(14, "left")
const named = Precedence.make(8, "left")
const infix = Precedence.make(10, "left")
const primary = Precedence.make(17, "left")

const binaryLevels: Record<Ast.BinaryOperator, Precedence.Operator> = {
  "*": Precedence.make(13, "left"),
  "/": Precedence.make(13, "left"),
  "%": Precedence.make(13, "left"),
  "+": Precedence.make(12, "left"),
  "-": Precedence.make(12, "left"),
  "..": Precedence.make(11, "left"),
  "..<": Precedence.make(11, "left"),
  "?:": Precedence.make(9, "left"),
  in: named,
  "!in": named,
  // Kotlin allows one comparison without parentheses: `a < b < c` doesn't parse.
  "<": Precedence.make(7, "none"),
  ">": Precedence.make(7, "none"),
  "<=": Precedence.make(7, "none"),
  ">=": Precedence.make(7, "none"),
  "==": Precedence.make(6, "left"),
  "!=": Precedence.make(6, "left"),
  "===": Precedence.make(6, "left"),
  "!==": Precedence.make(6, "left"),
  "&&": Precedence.make(5, "left"),
  "||": Precedence.make(4, "left")
}

const binaryLevel = (node: Ast.BinaryExpression): Precedence.Operator =>
  Predicate.isString(node.operator) ? binaryLevels[node.operator] : infix

const isNegativeNumber = (node: Ast.Expression): boolean =>
  (Predicate.isTagged(node, "IntegerConstant") && node.value.value < 0n) ||
  (Predicate.isTagged(node, "FloatConstant") && (node.value.value < 0 || Object.is(node.value.value, -0)))

const levelOf = (node: Ast.Expression): Precedence.Operator =>
  Match.value(node).pipe(
    Match.tags({
      BinaryExpression: binaryLevel,
      IsExpression: () => named,
      AsExpression: () => asLevel,
      PrefixExpression: () => prefix,
      PostfixExpression: () => postfix,
      CallExpression: () => postfix,
      QualifiedExpression: () => postfix,
      ArrayAccessExpression: () => postfix
    }),
    Match.orElse((other) => (isNegativeNumber(other) ? prefix : primary))
  )

/**
 * What follows an expression where it is printed: nothing that could join
 * it (`end`), an `else` belonging to an enclosing `if`, or anything else,
 * such as an operator.
 */
type Tail = "end" | "else" | "operator"

// Some expressions run on to the right: `if (a) b else c + d` reads `c + d`
// as the else branch, and `return x + y` returns the sum. Printed where
// something follows, they need parentheses.
const runsOn = (node: Ast.Expression, tail: Tail): boolean =>
  Match.value(node).pipe(
    Match.tags({
      IfExpression: (ifNode) => tail === "operator" || (tail === "else" && ifNode.elseBranch === undefined),
      ReturnExpression: () => tail === "operator",
      ThrowExpression: () => tail === "operator"
    }),
    Match.orElse(() => false)
  )

const child = (node: Ast.Expression, tail: Tail, needsParens: boolean): Doc.Doc =>
  needsParens || runsOn(node, tail) ? parenthesized(expression(node)) : expressionIn(node, tail)

// A receiver, callee or postfix operand.
const postfixOperand = (node: Ast.Expression): Doc.Doc =>
  child(node, "operator", levelOf(node).precedence < postfix.precedence)

interface Labeled {
  readonly label?: CoreIdentifier.Identifier
}

// `return@label`, `this@Outer`.
const jump = (keyword: string, node: Labeled): Doc.Doc =>
  Doc.concat(
    Doc.text(keyword),
    node.label === undefined ? Doc.empty : Doc.concat(Doc.text("@"), Identifier.print(node.label))
  )

const blockOf = (statements: ReadonlyArray<Ast.Statement>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(statements)
    ? Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, statementList(statements))),
        Doc.hardline,
        Doc.text("}")
      )
    : Doc.text("{}")

const statementList = (statements: ReadonlyArray<Ast.Statement>): Doc.Doc =>
  Doc.join(
    Array.map(statements, (node) => statementIn(node, "end")),
    Doc.hardline
  )

/**
 * Prints a block, `{ … }`, one statement per line.
 *
 * @since 0.0.0
 * @category statements
 */
export const block = (node: Ast.Block): Doc.Doc => blockOf(node.statements)

const identifierOrUnderscore = (name: CoreIdentifier.Identifier | "_"): Doc.Doc =>
  Predicate.isString(name) ? Doc.text(name) : Identifier.print(name)

const lambdaParameter = (node: Ast.LambdaParameter): Doc.Doc =>
  Doc.concat(
    identifierOrUnderscore(node.name),
    node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.type))
  )

const lambda = (node: Ast.LambdaExpression): Doc.Doc => {
  const parameters = Array.isReadonlyArrayNonEmpty(node.parameters)
    ? Doc.concat(Doc.text(" "), Doc.join(Array.map(node.parameters, lambdaParameter), Doc.text(", ")), Doc.text(" ->"))
    : Doc.empty
  if (!Array.isReadonlyArrayNonEmpty(node.statements)) {
    return Array.isReadonlyArrayNonEmpty(node.parameters)
      ? Doc.concat(Doc.text("{"), parameters, Doc.text(" }"))
      : Doc.text("{}")
  }
  return Doc.group(
    Doc.concat(
      Doc.text("{"),
      parameters,
      Doc.indent(Doc.concat(Doc.line, statementList(node.statements))),
      Doc.line,
      Doc.text("}")
    )
  )
}

const trailingLambda = (node: Ast.LambdaExpression | Ast.LabeledExpression): Doc.Doc =>
  Predicate.isTagged(node, "LambdaExpression") ? lambda(node) : labeled(node)

const labeled = (node: Ast.LabeledExpression): Doc.Doc =>
  Doc.concat(Identifier.print(node.label), Doc.text("@"), lambda(node.expression))

const valueArgument = (node: Ast.ValueArgument): Doc.Doc =>
  Doc.concat(
    node.name === undefined ? Doc.empty : Doc.concat(Identifier.print(node.name), Doc.text(" = ")),
    node.isSpread ? Doc.text("*") : Doc.empty,
    expression(node.expression)
  )

const callSuffix = (node: Ast.CallExpression): Doc.Doc =>
  Doc.concat(
    typeArguments(node.typeArguments),
    node.trailingLambda !== undefined && !Array.isReadonlyArrayNonEmpty(node.arguments)
      ? Doc.empty
      : list("(", Array.map(node.arguments, valueArgument), ")"),
    node.trailingLambda === undefined ? Doc.empty : Doc.concat(Doc.text(" "), trailingLambda(node.trailingLambda))
  )

const call = (node: Ast.CallExpression): Doc.Doc => Doc.concat(postfixOperand(node.callee), callSuffix(node))

const selector = (node: Ast.NameReference | Ast.CallExpression): Doc.Doc =>
  Predicate.isTagged(node, "NameReference") ? Identifier.print(node.name) : call(node)

// `a.b().c()`: the receivers of a chain, innermost first.
const chainOf = (node: Ast.QualifiedExpression): readonly [Ast.Expression, ReadonlyArray<Ast.QualifiedExpression>] =>
  Predicate.isTagged(node.receiver, "QualifiedExpression")
    ? ((inner) => [inner[0], [...inner[1], node]] as const)(chainOf(node.receiver))
    : [node.receiver, [node]]

// A chain of two or more calls breaks before each `.` when it doesn't fit.
const qualified = (node: Ast.QualifiedExpression): Doc.Doc => {
  const [head, links] = chainOf(node)
  const parts = Array.map(links, (link) => Doc.concat(Doc.text(link.operator), selector(link.selector)))
  const calls = Array.filter(links, (link) => Predicate.isTagged(link.selector, "CallExpression")).length
  return calls < 2
    ? Doc.concat(postfixOperand(head), ...parts)
    : Doc.group(
        Doc.concat(
          postfixOperand(head),
          Doc.indent(Doc.concat(...Array.map(parts, (part) => Doc.concat(Doc.softline, part))))
        )
      )
}

// Two prefix operators in a row would lex as one (`--x`, `!!x`), so a prefix
// operand that starts with one is parenthesised.
const prefixExpression = (node: Ast.PrefixExpression, tail: Tail): Doc.Doc =>
  Doc.concat(
    Doc.text(node.operator),
    child(
      node.operand,
      tail,
      levelOf(node.operand).precedence < prefix.precedence ||
        Predicate.isTagged(node.operand, "PrefixExpression") ||
        isNegativeNumber(node.operand)
    )
  )

// A cast or type check right before `<` would read the `<` as type arguments.
const typeTestBefore = (node: Ast.Expression, operator: Ast.BinaryExpression["operator"]): boolean =>
  operator === "<" && (Predicate.isTagged(node, "AsExpression") || Predicate.isTagged(node, "IsExpression"))

const isRange = (operator: string): boolean => operator === ".." || operator === "..<"

const operatorText = (node: Ast.BinaryExpression): string =>
  Predicate.isString(node.operator) ? node.operator : node.operator.text

// `a + b - c` is one chain: its operands and, after the first, each operator
// with the operand that follows it.
const chain = (node: Ast.BinaryExpression, tail: Tail): readonly [Doc.Doc, ReadonlyArray<Doc.Doc>] => {
  const level = binaryLevel(node)
  const operator = operatorText(node)
  const leftNeedsParens =
    Precedence.needsParens(level, levelOf(node.left), "left") || typeTestBefore(node.left, node.operator)
  const [head, rest] =
    !leftNeedsParens &&
    Predicate.isTagged(node.left, "BinaryExpression") &&
    binaryLevel(node.left).precedence === level.precedence &&
    !isRange(operatorText(node.left))
      ? chain(node.left, "operator")
      : [child(node.left, "operator", leftNeedsParens), []]
  const right = child(node.right, tail, Precedence.needsParens(level, levelOf(node.right), "right"))
  return [head, Array.append(rest, Doc.concat(Doc.text(` ${operator}`), Doc.line, right))]
}

// Ranges are written tight. Any other chain breaks after every operator once
// it doesn't fit, which Kotlin allows without changing the meaning.
const binary = (node: Ast.BinaryExpression, tail: Tail): Doc.Doc => {
  if (isRange(operatorText(node))) {
    const level = binaryLevel(node)
    return Doc.concat(
      child(node.left, "operator", Precedence.needsParens(level, levelOf(node.left), "left")),
      Doc.text(operatorText(node)),
      child(node.right, tail, Precedence.needsParens(level, levelOf(node.right), "right"))
    )
  }
  const [head, rest] = chain(node, tail)
  return Doc.group(Doc.concat(head, Doc.indent(Doc.concat(...rest))))
}

const typeTest = (left: Ast.Expression, level: Precedence.Operator, keyword: string, of: Ast.Type): Doc.Doc =>
  Doc.concat(
    child(left, "operator", Precedence.needsParens(level, levelOf(left), "left")),
    Doc.text(` ${keyword} `),
    type(of)
  )

const ifExpression = (node: Ast.IfExpression, tail: Tail): Doc.Doc => {
  const head = Doc.concat(Doc.text("if ("), expression(node.condition), Doc.text(")"))
  if (node.elseBranch === undefined) {
    return Doc.group(Doc.concat(head, controlBody(node.thenBranch, tail)))
  }
  const elseBranch = node.elseBranch
  const elseDoc = Predicate.isTagged(elseBranch, "IfExpression")
    ? Doc.concat(Doc.text(" "), ifExpressionOrParens(elseBranch, tail))
    : controlBody(elseBranch, tail)
  return Doc.group(
    Doc.concat(
      head,
      controlBody(node.thenBranch, "else"),
      Predicate.isTagged(node.thenBranch, "Block") ? Doc.text(" ") : Doc.line,
      Doc.text("else"),
      elseDoc
    )
  )
}

// An `else if` whose own branches would absorb what follows.
const ifExpressionOrParens = (node: Ast.IfExpression, tail: Tail): Doc.Doc =>
  runsOn(node, tail) ? parenthesized(ifExpression(node, "end")) : ifExpression(node, tail)

// A block follows on the same line; a single statement goes on the next line
// when the whole construct doesn't fit.
const controlBody = (node: Ast.ControlStructureBody, tail: Tail): Doc.Doc =>
  Predicate.isTagged(node, "Block")
    ? Doc.concat(Doc.text(" "), block(node))
    : Doc.indent(Doc.concat(Doc.line, statementIn(node, tail)))

const whenCondition = (node: Ast.WhenCondition): Doc.Doc =>
  Match.valueTags(node, {
    WhenConditionWithExpression: (condition) => expression(condition.expression),
    WhenConditionInRange: (condition) =>
      Doc.concat(Doc.text(condition.isNegated ? "!in " : "in "), expression(condition.expression)),
    WhenConditionIsPattern: (condition) =>
      Doc.concat(Doc.text(condition.isNegated ? "!is " : "is "), type(condition.type))
  })

const whenBranch = (conditions: Doc.Doc, body: Ast.ControlStructureBody): Doc.Doc =>
  Doc.concat(
    conditions,
    Doc.text(" ->"),
    Predicate.isTagged(body, "Block")
      ? Doc.concat(Doc.text(" "), block(body))
      : Doc.group(Doc.indent(Doc.concat(Doc.line, statementIn(body, "end"))))
  )

const whenExpression = (node: Ast.WhenExpression): Doc.Doc => {
  const entries = Array.map(node.entries, (entry) =>
    Comment.withTrivia(
      whenBranch(Doc.join(Array.map(entry.conditions, whenCondition), Doc.text(", ")), entry.body),
      entry
    )
  )
  const branches = node.else === undefined ? entries : [...entries, whenBranch(Doc.text("else"), node.else)]
  return Doc.concat(
    Doc.text("when"),
    node.subject === undefined ? Doc.empty : Doc.concat(Doc.text(" ("), expression(node.subject), Doc.text(")")),
    Doc.text(" "),
    Array.isReadonlyArrayNonEmpty(branches)
      ? Doc.concat(
          Doc.text("{"),
          Doc.indent(Doc.concat(Doc.hardline, Doc.join(branches, Doc.hardline))),
          Doc.hardline,
          Doc.text("}")
        )
      : Doc.text("{}")
  )
}

const tryExpression = (node: Ast.TryExpression): Doc.Doc =>
  Doc.concat(
    Doc.text("try "),
    block(node.block),
    ...Array.map(node.catches, (clause) =>
      Doc.concat(
        Doc.text(" catch ("),
        Identifier.print(clause.name),
        Doc.text(": "),
        type(clause.type),
        Doc.text(") "),
        block(clause.block)
      )
    ),
    node.finally === undefined ? Doc.empty : Doc.concat(Doc.text(" finally "), block(node.finally))
  )

const isIdentifierPart = /^[\p{L}\p{Nd}_]/u

// Adjacent text entries print as one, so escaping sees the whole run.
const mergeText = (entries: ReadonlyArray<Ast.StringTemplateEntry>): ReadonlyArray<Ast.StringTemplateEntry> =>
  Array.reduce(entries, Array.empty<Ast.StringTemplateEntry>(), (merged, entry) => {
    const last = Array.last(merged)
    return Predicate.isTagged(entry, "StringLiteral") &&
      Option.isSome(last) &&
      Predicate.isTagged(last.value, "StringLiteral")
      ? Array.append(
          Array.dropRight(merged, 1),
          new CoreLiteral.StringLiteral({ value: last.value.value + entry.value })
        )
      : Array.append(merged, entry)
  })

const stringTemplate = (node: Ast.StringTemplate): Doc.Doc => {
  const entries = mergeText(node.entries)
  const quote = node.raw ? '"""' : '"'
  const parts = Array.map(entries, (entry, index) => {
    const next = entries[index + 1]
    return Match.valueTags(entry, {
      StringLiteral: (text) =>
        Doc.text(
          node.raw ? Literal.rawText(text.value, index === entries.length - 1) : Literal.escapedText(text.value)
        ),
      // `$name` would run into identifier characters after it, and can't hold a backticked name.
      SimpleNameStringTemplateEntry: (simple) =>
        simple.name.text !== simple.name.name ||
        (next !== undefined && Predicate.isTagged(next, "StringLiteral") && isIdentifierPart.test(next.value))
          ? Doc.text(`\${${simple.name.text}}`)
          : Doc.text(`$${simple.name.text}`),
      BlockStringTemplateEntry: (blockEntry) =>
        Doc.concat(Doc.text("${"), expression(blockEntry.expression), Doc.text("}"))
    })
  })
  return Doc.concat(Doc.text(quote), ...parts, Doc.text(quote))
}

const expressionIn = (node: Ast.Expression, tail: Tail): Doc.Doc =>
  Match.valueTags(node, {
    CharConstant: Literal.print,
    IntegerConstant: Literal.print,
    FloatConstant: Literal.print,
    BooleanConstant: Literal.print,
    NullConstant: Literal.print,
    StringTemplate: stringTemplate,
    NameReference: (name) => Identifier.print(name.name),
    ThisExpression: (self) => jump("this", self),
    SuperExpression: (self) => jump("super", self),
    LambdaExpression: lambda,
    LabeledExpression: labeled,
    CallExpression: call,
    QualifiedExpression: qualified,
    ArrayAccessExpression: (access) =>
      Doc.concat(postfixOperand(access.array), list("[", Array.map(access.indices, expression), "]")),
    PostfixExpression: (operation) => Doc.concat(postfixOperand(operation.operand), Doc.text(operation.operator)),
    PrefixExpression: (operation) => prefixExpression(operation, tail),
    BinaryExpression: (operation) => binary(operation, tail),
    IsExpression: (test) => typeTest(test.left, named, test.isNegated ? "!is" : "is", test.type),
    AsExpression: (cast) => typeTest(cast.left, asLevel, cast.isSafe ? "as?" : "as", cast.type),
    IfExpression: (ifNode) => ifExpression(ifNode, tail),
    WhenExpression: whenExpression,
    TryExpression: tryExpression,
    ReturnExpression: (ret) =>
      Doc.concat(
        jump("return", ret),
        ret.expression === undefined ? Doc.empty : Doc.concat(Doc.text(" "), child(ret.expression, tail, false))
      ),
    ThrowExpression: (thrown) => Doc.concat(Doc.text("throw "), child(thrown.expression, tail, false)),
    BreakExpression: (jumpNode) => jump("break", jumpNode),
    ContinueExpression: (jumpNode) => jump("continue", jumpNode)
  })

/**
 * Prints an expression, parenthesising subexpressions wherever precedence,
 * associativity or the grammar needs it.
 *
 * @since 0.0.0
 * @category expressions
 */
export const expression = (node: Ast.Expression): Doc.Doc => expressionIn(node, "end")

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

// The expression a statement starts with.
const leftmost = (node: Ast.Expression): Ast.Expression =>
  Match.value(node).pipe(
    Match.tags({
      BinaryExpression: (operation) => leftmost(operation.left),
      IsExpression: (test) => leftmost(test.left),
      AsExpression: (cast) => leftmost(cast.left),
      PostfixExpression: (operation) => leftmost(operation.operand),
      CallExpression: (callNode) => leftmost(callNode.callee),
      QualifiedExpression: (access) => leftmost(access.receiver),
      ArrayAccessExpression: (access) => leftmost(access.array)
    }),
    Match.orElse((other) => other)
  )

// A statement starting with a lambda would be read as a trailing lambda of
// the statement before it.
const expressionStatement = (node: Ast.Expression, tail: Tail): Doc.Doc => {
  const first = leftmost(node)
  return Predicate.isTagged(first, "LambdaExpression") || Predicate.isTagged(first, "LabeledExpression")
    ? parenthesized(expression(node))
    : child(node, tail, false)
}

// `outer@ for (…)`.
const loopLabel = (node: Labeled): Doc.Doc =>
  node.label === undefined ? Doc.empty : Doc.concat(Identifier.print(node.label), Doc.text("@ "))

const loopVariables = (node: Ast.ForStatement): Doc.Doc => {
  const names = Array.map(node.variables, identifierOrUnderscore)
  return Doc.concat(
    node.variables.length === 1 ? names[0] : parenthesized(Doc.join(names, Doc.text(", "))),
    node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.type))
  )
}

const statementIn = (node: Ast.Statement, tail: Tail): Doc.Doc =>
  Match.value(node).pipe(
    Match.tags({
      Property: (local) => property(local, tail),
      FunctionDeclaration: functionDeclaration,
      ClassDeclaration: classDeclaration,
      ObjectDeclaration: objectDeclaration,
      Assignment: (assignment) =>
        Comment.withTrivia(
          Doc.concat(
            child(assignment.target, "operator", false),
            Doc.text(` ${assignment.operator} `),
            expressionIn(assignment.value, tail)
          ),
          assignment
        ),
      ForStatement: (loop) =>
        Comment.withTrivia(
          Doc.group(
            Doc.concat(
              loopLabel(loop),
              Doc.text("for ("),
              loopVariables(loop),
              Doc.text(" in "),
              expression(loop.range),
              Doc.text(")"),
              controlBody(loop.body, tail)
            )
          ),
          loop
        ),
      WhileStatement: (loop) =>
        Comment.withTrivia(
          Doc.group(
            Doc.concat(
              loopLabel(loop),
              Doc.text("while ("),
              expression(loop.condition),
              Doc.text(")"),
              controlBody(loop.body, tail)
            )
          ),
          loop
        ),
      DoWhileStatement: (loop) =>
        Comment.withTrivia(
          Doc.group(
            Doc.concat(
              loopLabel(loop),
              Doc.text("do"),
              controlBody(loop.body, "operator"),
              Predicate.isTagged(loop.body, "Block") ? Doc.text(" ") : Doc.line,
              Doc.text("while ("),
              expression(loop.condition),
              Doc.text(")")
            )
          ),
          loop
        )
    }),
    Match.orElse((other) => expressionStatement(other, tail))
  )

/**
 * Prints a statement. A statement that would otherwise start with a lambda
 * is parenthesised, since a lambda on a new line attaches to the call
 * before it.
 *
 * @since 0.0.0
 * @category statements
 */
export const statement = (node: Ast.Statement): Doc.Doc => statementIn(node, "end")

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

// Kotlin's coding conventions order modifiers this way.
const modifierOrder: ReadonlyArray<Ast.Modifier> = Ast.Modifier.literals

const modifiers = (values: ReadonlyArray<Ast.Modifier>): Doc.Doc =>
  Doc.concat(
    ...Array.filterMap(modifierOrder, (modifier) =>
      Array.contains(values, modifier) ? Result.succeed(Doc.text(`${modifier} `)) : Result.failVoid
    )
  )

// A declaration's annotations go on their own lines, before its modifiers.
const declarationHead = (node: {
  readonly annotations: ReadonlyArray<Ast.Annotation>
  readonly modifiers: ReadonlyArray<Ast.Modifier>
}): Doc.Doc =>
  Doc.concat(
    ...Array.map(node.annotations, (item) => Doc.concat(annotation(item), Doc.hardline)),
    modifiers(node.modifiers)
  )

// What follows a name or parameter list when present: `: Type`, a body, …
const suffix =
  <A>(print: (value: A) => Doc.Doc) =>
  (value: Option.Option<A>): Doc.Doc =>
    Option.match(value, { onNone: () => Doc.empty, onSome: print })

const optionalType = suffix((node: Ast.Type) => Doc.concat(Doc.text(": "), type(node)))

const receiverType = (node: { readonly receiver?: Ast.Type }): Doc.Doc =>
  node.receiver === undefined ? Doc.empty : Doc.concat(operand(node.receiver), Doc.text("."))

// `<T> ` before a function or property name.
const leadingTypeParameters = (nodes: ReadonlyArray<Ast.TypeParameter>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes) ? Doc.concat(typeParameters(nodes), Doc.text(" ")) : Doc.empty

const parameter = (node: Ast.Parameter): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      annotations(node.annotations),
      modifiers(node.modifiers),
      node.binding === undefined ? Doc.empty : Doc.text(`${node.binding} `),
      Identifier.print(node.name),
      Doc.text(": "),
      type(node.type),
      node.defaultValue === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expression(node.defaultValue))
    ),
    node
  )

const parameters = (nodes: ReadonlyArray<Ast.Parameter>): Doc.Doc => list("(", Array.map(nodes, parameter), ")")

// `= value` or ` { … }`; an expression body moves to the next line when it
// doesn't fit.
const functionBody = suffix((body: Ast.Block | Ast.Expression) =>
  Predicate.isTagged(body, "Block")
    ? Doc.concat(Doc.text(" "), block(body))
    : Doc.concat(Doc.text(" ="), Doc.group(Doc.indent(Doc.concat(Doc.line, expression(body)))))
)

/**
 * Prints a function declaration.
 *
 * @since 0.0.0
 * @category declarations
 */
export const functionDeclaration = (node: Ast.FunctionDeclaration): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      declarationHead(node),
      Doc.text("fun "),
      leadingTypeParameters(node.typeParameters),
      receiverType(node),
      Identifier.print(node.name),
      parameters(node.parameters),
      optionalType(Option.fromUndefinedOr(node.returnType)),
      typeConstraints(node.typeConstraints),
      functionBody(Option.fromUndefinedOr(node.body))
    ),
    node
  )

const accessor = (keyword: string, node: Ast.PropertyGetter | Ast.PropertySetter, parameterName: Doc.Doc): Doc.Doc =>
  Doc.concat(
    Doc.hardline,
    annotations(node.annotations),
    modifiers(node.modifiers),
    Doc.text(keyword),
    node.body === undefined
      ? Doc.empty
      : Doc.concat(Doc.text("("), parameterName, Doc.text(")"), functionBody(Option.fromUndefinedOr(node.body)))
  )

const property = (node: Ast.Property, tail: Tail): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      declarationHead(node),
      Doc.text(node.isVar ? "var " : "val "),
      leadingTypeParameters(node.typeParameters),
      receiverType(node),
      Identifier.print(node.name),
      optionalType(Option.fromUndefinedOr(node.type)),
      typeConstraints(node.typeConstraints),
      node.initializer === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expressionIn(node.initializer, tail)),
      node.delegate === undefined ? Doc.empty : Doc.concat(Doc.text(" by "), expressionIn(node.delegate, tail)),
      Doc.indent(
        Doc.concat(
          node.getter === undefined ? Doc.empty : accessor("get", node.getter, Doc.empty),
          node.setter === undefined
            ? Doc.empty
            : accessor(
                "set",
                node.setter,
                node.setter.parameter === undefined ? Doc.text("value") : Identifier.print(node.setter.parameter)
              )
        )
      )
    ),
    node
  )

const superTypeEntry = (node: Ast.SuperTypeEntry): Doc.Doc =>
  Match.valueTags(node, {
    SuperType: (entry) => userType(entry.type),
    SuperTypeCall: (entry) =>
      Doc.concat(userType(entry.type), list("(", Array.map(entry.arguments, valueArgument), ")")),
    DelegatedSuperType: (entry) => Doc.concat(userType(entry.type), Doc.text(" by "), expression(entry.delegate))
  })

// A long supertype list moves to the following lines, one entry per line.
const superTypes = (nodes: ReadonlyArray<Ast.SuperTypeEntry>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(nodes)
    ? Doc.concat(
        Doc.text(" :"),
        Doc.group(
          Doc.indent(
            Doc.concat(Doc.line, Doc.join(Array.map(nodes, superTypeEntry), Doc.concat(Doc.text(","), Doc.line)))
          )
        )
      )
    : Doc.empty

const enumEntry = (node: Ast.EnumEntry): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      annotations(node.annotations),
      Identifier.print(node.name),
      node.arguments === undefined ? Doc.empty : list("(", Array.map(node.arguments, valueArgument), ")"),
      node.body === undefined ? Doc.empty : Doc.concat(Doc.text(" "), classBody(node.body))
    ),
    node
  )

// Properties sit on consecutive lines; anything else gets a blank line around it.
const isCompact = (node: Ast.Declaration): boolean =>
  Predicate.isTagged(node, "Property") && node.getter === undefined && node.setter === undefined

const declarationList = (nodes: ReadonlyArray<Ast.Declaration>): Doc.Doc =>
  Doc.concat(
    ...Array.map(nodes, (node, index) => {
      const previous = nodes[index - 1]
      return Doc.concat(
        previous === undefined
          ? Doc.empty
          : isCompact(previous) && isCompact(node)
            ? Doc.hardline
            : Doc.concat(Doc.hardline, Doc.hardline),
        declaration(node)
      )
    })
  )

const classBody = (node: Ast.ClassBody): Doc.Doc => {
  const entries = Array.isReadonlyArrayNonEmpty(node.enumEntries)
    ? Doc.concat(
        Doc.join(Array.map(node.enumEntries, enumEntry), Doc.concat(Doc.text(","), Doc.hardline)),
        Array.isReadonlyArrayNonEmpty(node.members) ? Doc.text(";") : Doc.empty
      )
    : Doc.empty
  const members = declarationList(node.members)
  if (!Array.isReadonlyArrayNonEmpty(node.enumEntries) && !Array.isReadonlyArrayNonEmpty(node.members)) {
    return Doc.text("{}")
  }
  return Doc.concat(
    Doc.text("{"),
    Doc.indent(
      Doc.concat(
        Doc.hardline,
        entries,
        Array.isReadonlyArrayNonEmpty(node.enumEntries) && Array.isReadonlyArrayNonEmpty(node.members)
          ? Doc.concat(Doc.hardline, Doc.hardline)
          : Doc.empty,
        members
      )
    ),
    Doc.hardline,
    Doc.text("}")
  )
}

const optionalClassBody = suffix((node: Ast.ClassBody) => Doc.concat(Doc.text(" "), classBody(node)))

const primaryConstructor = (node: Ast.PrimaryConstructor): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(node.annotations) || Array.isReadonlyArrayNonEmpty(node.modifiers)
    ? Doc.concat(
        Doc.text(" "),
        annotations(node.annotations),
        modifiers(node.modifiers),
        Doc.text("constructor"),
        parameters(node.parameters)
      )
    : parameters(node.parameters)

/**
 * Prints a class or interface.
 *
 * @since 0.0.0
 * @category declarations
 */
export const classDeclaration = (node: Ast.ClassDeclaration): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      declarationHead(node),
      Doc.text(`${node.kind} `),
      Identifier.print(node.name),
      typeParameters(node.typeParameters),
      node.primaryConstructor === undefined ? Doc.empty : primaryConstructor(node.primaryConstructor),
      superTypes(node.superTypes),
      typeConstraints(node.typeConstraints),
      optionalClassBody(Option.fromUndefinedOr(node.body))
    ),
    node
  )

/**
 * Prints an object declaration or companion object.
 *
 * @since 0.0.0
 * @category declarations
 */
export const objectDeclaration = (node: Ast.ObjectDeclaration): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      declarationHead(node),
      Doc.text("object"),
      node.name === undefined ? Doc.empty : Doc.concat(Doc.text(" "), Identifier.print(node.name)),
      superTypes(node.superTypes),
      optionalClassBody(Option.fromUndefinedOr(node.body))
    ),
    node
  )

const secondaryConstructor = (node: Ast.SecondaryConstructor): Doc.Doc =>
  Comment.withTrivia(
    Doc.concat(
      declarationHead(node),
      Doc.text("constructor"),
      parameters(node.parameters),
      node.delegation === undefined
        ? Doc.empty
        : Doc.concat(
            Doc.text(` : ${node.delegation.target}`),
            list("(", Array.map(node.delegation.arguments, valueArgument), ")")
          ),
      node.body === undefined ? Doc.empty : Doc.concat(Doc.text(" "), block(node.body))
    ),
    node
  )

/**
 * Prints any declaration.
 *
 * @since 0.0.0
 * @category declarations
 */
export const declaration = (node: Ast.Declaration): Doc.Doc =>
  Match.valueTags(node, {
    ClassDeclaration: classDeclaration,
    ObjectDeclaration: objectDeclaration,
    FunctionDeclaration: functionDeclaration,
    Property: (propertyNode) => property(propertyNode, "end"),
    TypeAlias: (alias) =>
      Comment.withTrivia(
        Doc.concat(
          declarationHead(alias),
          Doc.text("typealias "),
          Identifier.print(alias.name),
          typeParameters(alias.typeParameters),
          Doc.text(" = "),
          type(alias.type)
        ),
        alias
      ),
    SecondaryConstructor: secondaryConstructor,
    AnonymousInitializer: (initializer) =>
      Comment.withTrivia(Doc.concat(Doc.text("init "), block(initializer.body)), initializer)
  })

const dotted = (names: ReadonlyArray<CoreIdentifier.Identifier>): Doc.Doc =>
  Doc.join(Array.map(names, Identifier.print), Doc.text("."))

const importDirective = (node: Ast.ImportDirective): Doc.Doc =>
  Doc.concat(
    Doc.text("import "),
    dotted(node.path),
    node.isAllUnder ? Doc.text(".*") : Doc.empty,
    node.alias === undefined ? Doc.empty : Doc.concat(Doc.text(" as "), Identifier.print(node.alias))
  )

/**
 * Prints a whole source file, ending with a newline. Its annotations print
 * as file annotations (`@file:JvmName("Main")`), whatever their target.
 *
 * @since 0.0.0
 * @category files
 */
export const sourceFile = (node: Ast.SourceFile): Doc.Doc => {
  const sections = Array.filter(
    [
      Array.isReadonlyArrayNonEmpty(node.annotations)
        ? Doc.join(
            Array.map(node.annotations, (fileAnnotation) => annotationFor(Option.some("file"), fileAnnotation)),
            Doc.hardline
          )
        : Doc.empty,
      node.packageName === undefined ? Doc.empty : Doc.concat(Doc.text("package "), dotted(node.packageName)),
      Doc.join(Array.map(node.imports, importDirective), Doc.hardline),
      declarationList(node.declarations)
    ],
    (section) => !Predicate.isTagged(section, "Empty")
  )
  return Comment.withTrivia(Doc.concat(Doc.join(sections, Doc.concat(Doc.hardline, Doc.hardline)), Doc.hardline), node)
}
