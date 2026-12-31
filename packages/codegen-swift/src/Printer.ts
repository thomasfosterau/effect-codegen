/**
 * Prints Swift syntax nodes as `Doc`s, which the core `Printer` lays out.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as CoreIdentifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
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

const declName = (name: Ast.DeclName): string => (Predicate.isString(name) ? name : name.text)

const parens = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// Expressions -------------------------------------------------------------------

// Swift's standard precedence groups, loosest first. Only the order matters.
const assignment = Precedence.make(0, "right")
const ternary = Precedence.make(1, "right")
const disjunction = Precedence.make(2, "left")
const conjunction = Precedence.make(3, "left")
const comparison = Precedence.make(4, "none")
const nilCoalescing = Precedence.make(5, "right")
const casting = Precedence.make(6, "left")
const rangeFormation = Precedence.make(7, "none")
const addition = Precedence.make(8, "left")
const multiplication = Precedence.make(9, "left")
const bitwiseShift = Precedence.make(10, "none")
// Prefix operators bind tighter than any infix one, and postfix ones (calls,
// member access, `!`, `?`) tighter still.
const prefix = Precedence.make(20, "right")
const postfix = Precedence.make(30, "left")
const primary = Precedence.make(40, "left")
// `try`, `await`, and `if` and `switch` expressions extend as far right as
// they can, so they are parenthesised as any operand.
const covering = Precedence.make(-1, "right")

const infixOperators: Record<Ast.InfixOperator, Precedence.Operator> = {
  "<<": bitwiseShift,
  ">>": bitwiseShift,
  "&<<": bitwiseShift,
  "&>>": bitwiseShift,
  "*": multiplication,
  "/": multiplication,
  "%": multiplication,
  "&": multiplication,
  "&*": multiplication,
  "+": addition,
  "-": addition,
  "|": addition,
  "^": addition,
  "&+": addition,
  "&-": addition,
  "...": rangeFormation,
  "..<": rangeFormation,
  "??": nilCoalescing,
  "<": comparison,
  "<=": comparison,
  ">": comparison,
  ">=": comparison,
  "==": comparison,
  "!=": comparison,
  "===": comparison,
  "!==": comparison,
  "~=": comparison,
  "&&": conjunction,
  "||": disjunction,
  "=": assignment,
  "*=": assignment,
  "/=": assignment,
  "%=": assignment,
  "+=": assignment,
  "-=": assignment,
  "<<=": assignment,
  ">>=": assignment,
  "&=": assignment,
  "|=": assignment,
  "^=": assignment
}

const isNegative = (node: Ast.Expr): boolean =>
  (Predicate.isTagged(node, "IntegerLiteralExpr") && node.value.value < 0n) ||
  (Predicate.isTagged(node, "FloatLiteralExpr") && (node.value.value < 0 || Object.is(node.value.value, -0)))

const precedenceOf = (node: Ast.Expr): Precedence.Operator =>
  isNegative(node)
    ? prefix
    : Match.valueTags(node, {
        InfixOperatorExpr: (infixOperatorExpr) => infixOperators[infixOperatorExpr.operator],
        TernaryExpr: () => ternary,
        AsExpr: () => casting,
        IsExpr: () => casting,
        TryExpr: () => covering,
        AwaitExpr: () => covering,
        IfExpr: () => covering,
        SwitchExpr: () => covering,
        PrefixOperatorExpr: () => prefix,
        InOutExpr: () => prefix,
        MemberAccessExpr: () => postfix,
        FunctionCallExpr: () => postfix,
        SubscriptCallExpr: () => postfix,
        ForceUnwrapExpr: () => postfix,
        OptionalChainingExpr: () => postfix,
        DeclReferenceExpr: () => primary,
        IntegerLiteralExpr: () => primary,
        FloatLiteralExpr: () => primary,
        BooleanLiteralExpr: () => primary,
        NilLiteralExpr: () => primary,
        StringLiteralExpr: () => primary,
        ArrayExpr: () => primary,
        DictionaryExpr: () => primary,
        TupleExpr: () => primary,
        DiscardAssignmentExpr: () => primary,
        KeyPathExpr: () => primary,
        ClosureExpr: () => primary
      })

// `child` printed where an operator of precedence `parent` expects it.
const operand = (parent: Precedence.Operator, child: Ast.Expr, side: Precedence.Side): Doc.Doc =>
  Precedence.needsParens(parent, precedenceOf(child), side) ? parens(expr(child)) : expr(child)

const isCovering = (node: Ast.Expr): boolean => precedenceOf(node) === covering

// The operands of a left-associative chain such as `a + b - c`, so the whole
// chain breaks together rather than stepping in at each level.
const leftChain = (
  node: Ast.InfixOperatorExpr
): readonly [Ast.Expr, ReadonlyArray<readonly [Ast.InfixOperator, Ast.Expr]>] => {
  const op = infixOperators[node.operator]
  const left = node.leftOperand
  if (
    op.associativity === "left" &&
    Predicate.isTagged(left, "InfixOperatorExpr") &&
    infixOperators[left.operator] === op
  ) {
    const [first, rest] = leftChain(left)
    return [first, Array.append(rest, [node.operator, node.rightOperand] as const)]
  }
  return [left, [[node.operator, node.rightOperand]]]
}

const infix = (node: Ast.InfixOperatorExpr): Doc.Doc => {
  const op = infixOperators[node.operator]
  if (op === assignment) {
    // `x = try f()` and `x = if c { 1 } else { 2 }` are allowed as written.
    const right = isCovering(node.rightOperand) ? expr(node.rightOperand) : operand(op, node.rightOperand, "right")
    return Doc.concat(operand(op, node.leftOperand, "left"), Doc.text(` ${node.operator} `), right)
  }
  const [first, rest] = leftChain(node)
  return Doc.group(
    Doc.concat(
      operand(op, first, "left"),
      Doc.indent(
        Doc.concat(
          ...Array.map(rest, ([operator, right]) =>
            Doc.concat(Doc.text(` ${operator}`), Doc.line, operand(op, right, "right"))
          )
        )
      )
    )
  )
}

const isChainLink = (
  node: Ast.Expr
): node is
  | Ast.MemberAccessExpr
  | Ast.FunctionCallExpr
  | Ast.SubscriptCallExpr
  | Ast.ForceUnwrapExpr
  | Ast.OptionalChainingExpr =>
  Predicate.isTagged(node, "MemberAccessExpr") ||
  Predicate.isTagged(node, "FunctionCallExpr") ||
  Predicate.isTagged(node, "SubscriptCallExpr") ||
  Predicate.isTagged(node, "ForceUnwrapExpr") ||
  Predicate.isTagged(node, "OptionalChainingExpr")

// Whether a member access on `base` may break onto its own line: after a
// call or subscript, as in a SwiftUI modifier chain.
const breaksBefore = (base: Ast.Expr): boolean =>
  Predicate.isTagged(base, "FunctionCallExpr") ||
  Predicate.isTagged(base, "SubscriptCallExpr") ||
  (Predicate.isTagged(base, "ForceUnwrapExpr") && breaksBefore(base.expression)) ||
  (Predicate.isTagged(base, "OptionalChainingExpr") && breaksBefore(base.expression))

const chainBase = (base: Ast.Expr): Doc.Doc => (isChainLink(base) ? chain(base) : operand(postfix, base, "left"))

const trailingClosures = (node: Ast.FunctionCallExpr): Doc.Doc =>
  node.trailingClosure === undefined
    ? Doc.empty
    : Doc.concat(
        Doc.text(" "),
        closure(node.trailingClosure),
        ...Array.map(node.additionalTrailingClosures ?? [], (closureElement) =>
          Doc.concat(Doc.text(` ${closureElement.label.text}: `), closure(closureElement.closure))
        )
      )

// A postfix chain without its enclosing group, so every link of one chain
// breaks together.
const chain = (
  node:
    | Ast.MemberAccessExpr
    | Ast.FunctionCallExpr
    | Ast.SubscriptCallExpr
    | Ast.ForceUnwrapExpr
    | Ast.OptionalChainingExpr
): Doc.Doc =>
  Match.valueTags(node, {
    MemberAccessExpr: (memberAccessExpr) =>
      memberAccessExpr.base === undefined
        ? Doc.text(`.${declName(memberAccessExpr.declName)}`)
        : Doc.concat(
            chainBase(memberAccessExpr.base),
            breaksBefore(memberAccessExpr.base) ? Doc.indent(Doc.softline) : Doc.empty,
            Doc.text(`.${declName(memberAccessExpr.declName)}`)
          ),
    FunctionCallExpr: (functionCallExpr) =>
      Doc.concat(
        chainBase(functionCallExpr.calledExpression),
        Array.isReadonlyArrayEmpty(functionCallExpr.arguments) && functionCallExpr.trailingClosure !== undefined
          ? Doc.empty
          : list("(", Array.map(functionCallExpr.arguments, labeled), ")"),
        trailingClosures(functionCallExpr)
      ),
    SubscriptCallExpr: (subscriptCallExpr) =>
      Doc.concat(
        chainBase(subscriptCallExpr.calledExpression),
        list("[", Array.map(subscriptCallExpr.arguments, labeled), "]")
      ),
    ForceUnwrapExpr: (forceUnwrapExpr) => Doc.concat(chainBase(forceUnwrapExpr.expression), Doc.text("!")),
    OptionalChainingExpr: (optionalChainingExpr) =>
      Doc.concat(chainBase(optionalChainingExpr.expression), Doc.text("?"))
  })

const closureParameter = (node: Ast.ClosureParameter): Doc.Doc =>
  Doc.concat(
    Doc.text(Predicate.isString(node.firstName) ? node.firstName : node.firstName.text),
    Doc.text(node.secondName === undefined ? "" : ` ${node.secondName.text}`),
    node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.type))
  )

const closureSignature = (node: Ast.ClosureSignature): Doc.Doc => {
  const parameters = node.parameters ?? []
  const parenthesized =
    node.parenthesized === true || Array.some(parameters, (parameter) => parameter.type !== undefined)
  const parts = Array.filter(
    [
      ...Array.map(node.attributes ?? [], attribute),
      node.capture === undefined
        ? Doc.empty
        : list(
            "[",
            Array.map(node.capture, (closureCapture) =>
              Doc.concat(
                Doc.text(
                  `${closureCapture.specifier === undefined ? "" : `${closureCapture.specifier} `}${declName(closureCapture.name)}`
                ),
                closureCapture.initializer === undefined
                  ? Doc.empty
                  : Doc.concat(Doc.text(" = "), expr(closureCapture.initializer))
              )
            ),
            "]"
          ),
      Doc.concat(
        parenthesized
          ? list("(", Array.map(parameters, closureParameter), ")")
          : Doc.join(Array.map(parameters, closureParameter), Doc.text(", ")),
        node.effectSpecifiers === undefined ? Doc.empty : effectSpecifiers(node.effectSpecifiers),
        node.returnType === undefined ? Doc.empty : Doc.concat(Doc.text(" -> "), type(node.returnType))
      )
    ],
    (doc) => !Predicate.isTagged(doc, "Empty")
  )
  return Doc.concat(Doc.join(parts, Doc.text(" ")), Doc.text(" in"))
}

const closure = (node: Ast.ClosureExpr): Doc.Doc => {
  const signature =
    node.signature === undefined ? Doc.empty : Doc.concat(Doc.text(" "), closureSignature(node.signature))
  if (Array.isReadonlyArrayEmpty(node.statements)) {
    return node.signature === undefined ? Doc.text("{}") : Doc.concat(Doc.text("{"), signature, Doc.text(" }"))
  }
  return Doc.group(
    Doc.concat(
      Doc.text("{"),
      signature,
      Doc.indent(Doc.concat(Doc.line, statements(node.statements))),
      Doc.line,
      Doc.text("}")
    )
  )
}

const keyPathComponent = (node: Ast.KeyPathComponent, index: number): Doc.Doc =>
  Match.valueTags(node, {
    KeyPathPropertyComponent: (propertyComponent) =>
      Doc.text(`${index === 0 ? "" : "."}${declName(propertyComponent.declName)}`),
    KeyPathOptionalComponent: (optionalComponent) => Doc.text(optionalComponent.questionOrExclamationMark),
    KeyPathSubscriptComponent: (subscriptComponent) => list("[", Array.map(subscriptComponent.arguments, labeled), "]")
  })

// Whether `node` holds a closure outside any brackets, which in a condition
// would be read as the statement's body.
const hasTrailingClosure = (node: Ast.Expr): boolean =>
  Match.valueTags(node, {
    ClosureExpr: () => true,
    IfExpr: () => true,
    SwitchExpr: () => true,
    FunctionCallExpr: (functionCallExpr) =>
      functionCallExpr.trailingClosure !== undefined || hasTrailingClosure(functionCallExpr.calledExpression),
    MemberAccessExpr: (memberAccessExpr) =>
      memberAccessExpr.base !== undefined && hasTrailingClosure(memberAccessExpr.base),
    SubscriptCallExpr: (subscriptCallExpr) => hasTrailingClosure(subscriptCallExpr.calledExpression),
    ForceUnwrapExpr: (forceUnwrapExpr) => hasTrailingClosure(forceUnwrapExpr.expression),
    OptionalChainingExpr: (optionalChainingExpr) => hasTrailingClosure(optionalChainingExpr.expression),
    PrefixOperatorExpr: (prefixOperatorExpr) => hasTrailingClosure(prefixOperatorExpr.expression),
    InOutExpr: (inOutExpr) => hasTrailingClosure(inOutExpr.expression),
    InfixOperatorExpr: (infixOperatorExpr) =>
      hasTrailingClosure(infixOperatorExpr.leftOperand) || hasTrailingClosure(infixOperatorExpr.rightOperand),
    TernaryExpr: (ternaryExpr) =>
      hasTrailingClosure(ternaryExpr.condition) ||
      hasTrailingClosure(ternaryExpr.thenExpression) ||
      hasTrailingClosure(ternaryExpr.elseExpression),
    AsExpr: (asExpr) => hasTrailingClosure(asExpr.expression),
    IsExpr: (isExpr) => hasTrailingClosure(isExpr.expression),
    TryExpr: (tryExpr) => hasTrailingClosure(tryExpr.expression),
    AwaitExpr: (awaitExpr) => hasTrailingClosure(awaitExpr.expression),
    DeclReferenceExpr: () => false,
    IntegerLiteralExpr: () => false,
    FloatLiteralExpr: () => false,
    BooleanLiteralExpr: () => false,
    NilLiteralExpr: () => false,
    StringLiteralExpr: () => false,
    ArrayExpr: () => false,
    DictionaryExpr: () => false,
    TupleExpr: () => false,
    DiscardAssignmentExpr: () => false,
    KeyPathExpr: () => false
  })

// An expression before a statement's `{`, parenthesised if a closure in it
// would be taken for that `{`.
const conditionExpr = (node: Ast.Expr): Doc.Doc => (hasTrailingClosure(node) ? parens(expr(node)) : expr(node))

/**
 * Prints an expression, adding the parentheses Swift's precedence groups
 * need.
 *
 * @since 0.0.0
 * @category printing
 */
export const expr = (node: Ast.Expr): Doc.Doc =>
  Match.valueTags(node, {
    DeclReferenceExpr: (ref) => Doc.text(declName(ref.baseName)),
    IntegerLiteralExpr: (lit) => Doc.text(integerText(lit)),
    FloatLiteralExpr: (lit) => Doc.text(Literal.floatText(lit.value.value)),
    BooleanLiteralExpr: (lit) => Doc.text(lit.value.value ? "true" : "false"),
    NilLiteralExpr: () => Doc.text("nil"),
    StringLiteralExpr: (lit) =>
      printString(lit, (segment) => Doc.join(Array.map(segment.expressions, labeled), Doc.text(", "))),
    MemberAccessExpr: (memberAccessExpr) => Doc.group(chain(memberAccessExpr)),
    FunctionCallExpr: (functionCallExpr) => Doc.group(chain(functionCallExpr)),
    SubscriptCallExpr: (subscriptCallExpr) => Doc.group(chain(subscriptCallExpr)),
    ForceUnwrapExpr: (forceUnwrapExpr) => Doc.group(chain(forceUnwrapExpr)),
    OptionalChainingExpr: (optionalChainingExpr) => Doc.group(chain(optionalChainingExpr)),
    PrefixOperatorExpr: (prefixOperatorExpr) =>
      // `- -x` would lex as `--x`, so a prefix operand of a prefix operator is parenthesised too.
      Doc.concat(
        Doc.text(prefixOperatorExpr.operator),
        precedenceOf(prefixOperatorExpr.expression).precedence <= prefix.precedence
          ? parens(expr(prefixOperatorExpr.expression))
          : expr(prefixOperatorExpr.expression)
      ),
    InOutExpr: (inOutExpr) => Doc.concat(Doc.text("&"), operand(postfix, inOutExpr.expression, "right")),
    InfixOperatorExpr: infix,
    TernaryExpr: (ternaryExpr) =>
      Doc.group(
        Doc.concat(
          operand(ternary, ternaryExpr.condition, "left"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.text("? "),
              // The middle operand is bracketed by `?` and `:`, so only assignment needs parentheses.
              precedenceOf(ternaryExpr.thenExpression).precedence <= assignment.precedence
                ? parens(expr(ternaryExpr.thenExpression))
                : expr(ternaryExpr.thenExpression),
              Doc.line,
              Doc.text(": "),
              operand(ternary, ternaryExpr.elseExpression, "right")
            )
          )
        )
      ),
    AsExpr: (asExpr) =>
      Doc.concat(
        operand(casting, asExpr.expression, "left"),
        Doc.text(` as${asExpr.questionOrExclamationMark ?? ""} `),
        type(asExpr.type)
      ),
    IsExpr: (isExpr) => Doc.concat(operand(casting, isExpr.expression, "left"), Doc.text(" is "), type(isExpr.type)),
    TryExpr: (tryExpr) =>
      Doc.concat(Doc.text(`try${tryExpr.questionOrExclamationMark ?? ""} `), expr(tryExpr.expression)),
    // Swift wants `try` before `await`, so `await` over `try` keeps the `try` in parentheses.
    AwaitExpr: (awaitExpr) =>
      Doc.concat(
        Doc.text("await "),
        Predicate.isTagged(awaitExpr.expression, "TryExpr")
          ? parens(expr(awaitExpr.expression))
          : expr(awaitExpr.expression)
      ),
    ArrayExpr: (arrayExpr) => list("[", Array.map(arrayExpr.elements, expr), "]"),
    DictionaryExpr: (dictionaryExpr) =>
      Array.isReadonlyArrayEmpty(dictionaryExpr.elements)
        ? Doc.text("[:]")
        : list(
            "[",
            Array.map(dictionaryExpr.elements, (el) => Doc.concat(expr(el.key), Doc.text(": "), expr(el.value))),
            "]"
          ),
    TupleExpr: (tupleExpr) => list("(", Array.map(tupleExpr.elements, labeled), ")"),
    DiscardAssignmentExpr: () => Doc.text("_"),
    KeyPathExpr: (keyPathExpr) =>
      Doc.concat(
        Doc.text("\\"),
        keyPathExpr.root === undefined ? Doc.empty : type(keyPathExpr.root),
        Doc.text(Predicate.isTagged(Array.headNonEmpty(keyPathExpr.components), "KeyPathPropertyComponent") ? "." : ""),
        ...Array.map(keyPathExpr.components, keyPathComponent)
      ),
    ClosureExpr: closure,
    IfExpr: ifExpr,
    SwitchExpr: switchExpr
  })

// Patterns ----------------------------------------------------------------------

/**
 * Prints a pattern.
 *
 * @since 0.0.0
 * @category printing
 */
export const pattern = (node: Ast.Pattern): Doc.Doc =>
  Match.valueTags(node, {
    IdentifierPattern: (identifierPattern) => Doc.text(identifierPattern.identifier.text),
    WildcardPattern: () => Doc.text("_"),
    TuplePattern: tuplePattern,
    ValueBindingPattern: (valueBindingPattern) =>
      Doc.concat(Doc.text(`${valueBindingPattern.bindingSpecifier} `), pattern(valueBindingPattern.pattern)),
    EnumCasePattern: (enumCasePattern) =>
      Doc.concat(
        enumCasePattern.type === undefined ? Doc.empty : type(enumCasePattern.type),
        Doc.text(`.${enumCasePattern.caseName.text}`),
        enumCasePattern.associatedValues === undefined ? Doc.empty : tuplePattern(enumCasePattern.associatedValues)
      ),
    OptionalPattern: (optionalPattern) => Doc.concat(pattern(optionalPattern.subPattern), Doc.text("?")),
    IsTypePattern: (isTypePattern) => Doc.concat(Doc.text("is "), type(isTypePattern.type)),
    AsTypePattern: (asTypePattern) =>
      Doc.concat(pattern(asTypePattern.pattern), Doc.text(" as "), type(asTypePattern.type)),
    ExpressionPattern: (expressionPattern) => expr(expressionPattern.expression)
  })

const tuplePattern = (node: Ast.TuplePattern): Doc.Doc =>
  list(
    "(",
    Array.map(node.elements, (el) =>
      Doc.concat(Doc.text(el.label === undefined ? "" : `${el.label.text}: `), pattern(el.pattern))
    ),
    ")"
  )

// Statements --------------------------------------------------------------------

const statements = (nodes: ReadonlyArray<Ast.Stmt>): Doc.Doc => spaced(nodes, member)

/**
 * Prints statements between braces, one per line, or `{}` when there are
 * none.
 *
 * @since 0.0.0
 * @category printing
 */
export const codeBlock = (nodes: ReadonlyArray<Ast.Stmt>): Doc.Doc =>
  Array.isReadonlyArrayEmpty(nodes)
    ? Doc.text("{}")
    : Doc.concat(Doc.text("{"), Doc.indent(Doc.concat(Doc.hardline, statements(nodes))), Doc.hardline, Doc.text("}"))

const condition = (node: Ast.ConditionElement): Doc.Doc =>
  Predicate.isTagged(node, "OptionalBindingCondition")
    ? Doc.concat(
        Doc.text(`${node.bindingSpecifier} `),
        pattern(node.pattern),
        node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.type)),
        node.initializer === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), conditionExpr(node.initializer))
      )
    : Predicate.isTagged(node, "MatchingPatternCondition")
      ? Doc.concat(Doc.text("case "), pattern(node.pattern), Doc.text(" = "), conditionExpr(node.initializer))
      : conditionExpr(node)

// `keyword conditions `, with the conditions one per line when they don't fit.
const conditions = (keyword: string, nodes: ReadonlyArray<Ast.ConditionElement>): Doc.Doc =>
  Doc.group(
    Doc.concat(
      Doc.text(`${keyword} `),
      Doc.align(Doc.join(Array.map(nodes, condition), Doc.concat(Doc.text(","), Doc.line))),
      Doc.text(" ")
    )
  )

const whereClause = (node: { readonly whereClause?: Ast.Expr }): Doc.Doc =>
  node.whereClause === undefined ? Doc.empty : Doc.concat(Doc.text(" where "), conditionExpr(node.whereClause))

function ifExpr(node: Ast.IfExpr): Doc.Doc {
  const elseBody = node.elseBody
  return Doc.concat(
    conditions("if", node.conditions),
    codeBlock(node.body),
    elseBody === undefined
      ? Doc.empty
      : Doc.concat(
          Doc.text(" else "),
          Predicate.isTagged(elseBody, "IfExpr") ? ifExpr(elseBody) : codeBlock(elseBody.statements)
        )
  )
}

const switchCase = (node: Ast.SwitchCase): Doc.Doc =>
  withTrivia(
    node,
    Doc.concat(
      node.items === undefined
        ? Doc.text("default:")
        : Doc.concat(
            Doc.text("case "),
            Doc.align(
              Doc.join(
                Array.map(node.items, (item) => Doc.concat(pattern(item.pattern), whereClause(item))),
                Doc.concat(Doc.text(","), Doc.line)
              )
            ),
            Doc.text(":")
          ),
      Doc.indent(Doc.concat(Doc.hardline, statements(node.statements)))
    )
  )

function switchExpr(node: Ast.SwitchExpr): Doc.Doc {
  return Doc.concat(
    Doc.text("switch "),
    conditionExpr(node.subject),
    Array.isReadonlyArrayEmpty(node.cases)
      ? Doc.text(" {}")
      : Doc.concat(
          Doc.text(" {"),
          Doc.hardline,
          Doc.join(Array.map(node.cases, switchCase), Doc.hardline),
          Doc.hardline,
          Doc.text("}")
        )
  )
}

const catchClause = (node: Ast.CatchClause): Doc.Doc =>
  Doc.concat(
    Doc.text(" catch "),
    Doc.join(
      Array.map(node.catchItems, (item) => Doc.concat(pattern(item.pattern), whereClause(item))),
      Doc.text(", ")
    ),
    Array.isReadonlyArrayEmpty(node.catchItems) ? Doc.empty : Doc.text(" "),
    codeBlock(node.body)
  )

const labelSuffix = (node: { readonly label?: { readonly text: string } }): string =>
  node.label === undefined ? "" : ` ${node.label.text}`

/**
 * Prints a statement with its comments.
 *
 * @since 0.0.0
 * @category printing
 */
export const stmt = (node: Ast.Stmt): Doc.Doc =>
  withTrivia(
    node,
    Match.valueTags(node, {
      ExpressionStmt: (expressionStmt) => expr(expressionStmt.expression),
      GuardStmt: (guardStmt) =>
        Doc.concat(conditions("guard", guardStmt.conditions), Doc.text("else "), codeBlock(guardStmt.body)),
      ForStmt: (forStmt) =>
        Doc.concat(
          Doc.text(`for ${forStmt.try === true ? "try " : ""}${forStmt.await === true ? "await " : ""}`),
          pattern(forStmt.pattern),
          forStmt.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(forStmt.type)),
          Doc.text(" in "),
          conditionExpr(forStmt.sequence),
          whereClause(forStmt),
          Doc.text(" "),
          codeBlock(forStmt.body)
        ),
      WhileStmt: (whileStmt) => Doc.concat(conditions("while", whileStmt.conditions), codeBlock(whileStmt.body)),
      RepeatStmt: (repeatStmt) =>
        Doc.concat(Doc.text("repeat "), codeBlock(repeatStmt.body), Doc.text(" while "), expr(repeatStmt.condition)),
      ReturnStmt: (returnStmt) =>
        returnStmt.expression === undefined
          ? Doc.text("return")
          : Doc.concat(Doc.text("return "), expr(returnStmt.expression)),
      ThrowStmt: (throwStmt) => Doc.concat(Doc.text("throw "), expr(throwStmt.expression)),
      DeferStmt: (deferStmt) => Doc.concat(Doc.text("defer "), codeBlock(deferStmt.body)),
      DoStmt: (doStmt) =>
        Doc.concat(Doc.text("do "), codeBlock(doStmt.body), ...Array.map(doStmt.catchClauses, catchClause)),
      BreakStmt: (breakStmt) => Doc.text(`break${labelSuffix(breakStmt)}`),
      ContinueStmt: (continueStmt) => Doc.text(`continue${labelSuffix(continueStmt)}`),
      FallThroughStmt: () => Doc.text("fallthrough"),
      LabeledStmt: (labeledStmt) => Doc.concat(Doc.text(`${labeledStmt.label.text}: `), stmt(labeledStmt.statement)),
      VariableDecl: declDoc,
      FunctionDecl: declDoc,
      TypeAliasDecl: declDoc,
      StructDecl: declDoc,
      ClassDecl: declDoc,
      EnumDecl: declDoc
    })
  )

// Declarations ------------------------------------------------------------------

const isImport = (node: Ast.Stmt | Ast.Decl): boolean => Predicate.isTagged(node, "ImportDecl")

// Items that sit on adjacent lines; a blank line separates anything else
// (types, functions, computed properties) from its neighbours, and imports
// from what follows them.
const isCompact = (node: Ast.Stmt | Ast.Decl): boolean =>
  Match.value(node).pipe(
    Match.tags({
      ImportDecl: () => true,
      TypeAliasDecl: () => true,
      AssociatedTypeDecl: () => true,
      EnumCaseDecl: () => true,
      VariableDecl: (variableDecl) =>
        Array.every(
          variableDecl.bindings,
          (binding) =>
            binding.accessors === undefined ||
            (!("statements" in binding.accessors) &&
              Array.every(binding.accessors, (accessorDecl) => accessorDecl.body === undefined))
        ),
      FunctionDecl: (functionDecl) => functionDecl.body === undefined,
      InitializerDecl: (initializerDecl) => initializerDecl.body === undefined,
      StructDecl: () => false,
      ClassDecl: () => false,
      EnumDecl: () => false,
      ProtocolDecl: () => false,
      ExtensionDecl: () => false
    }),
    Match.orElse(() => true)
  )

const spaced = (nodes: ReadonlyArray<Ast.Stmt | Ast.Decl>, print: (node: Ast.Stmt | Ast.Decl) => Doc.Doc): Doc.Doc =>
  Array.match(nodes, {
    onEmpty: () => Doc.empty,
    onNonEmpty: (all) =>
      Doc.concat(
        print(Array.headNonEmpty(all)),
        ...Array.map(Array.zip(all, Array.tailNonEmpty(all)), ([previous, node]) =>
          Doc.concat(
            Doc.hardline,
            isCompact(previous) && isCompact(node) && isImport(previous) === isImport(node) ? Doc.empty : Doc.hardline,
            print(node)
          )
        )
      )
  })

const block = (nodes: ReadonlyArray<Ast.Stmt | Ast.Decl>, print: (node: Ast.Stmt | Ast.Decl) => Doc.Doc): Doc.Doc =>
  Array.isReadonlyArrayEmpty(nodes)
    ? Doc.text("{}")
    : Doc.concat(Doc.text("{"), Doc.indent(Doc.concat(Doc.hardline, spaced(nodes, print))), Doc.hardline, Doc.text("}"))

// Attributes on a stored property or parameter stay on its line (`@State var`);
// on other declarations each takes a line of its own.
const attributes = (node: { readonly attributes?: ReadonlyArray<Ast.Attribute> }, inline: boolean): Doc.Doc =>
  Doc.concat(
    ...Array.map(node.attributes ?? [], (value) => Doc.concat(attribute(value), inline ? Doc.text(" ") : Doc.hardline))
  )

const declHead = (
  node: { readonly attributes?: ReadonlyArray<Ast.Attribute>; readonly modifiers?: ReadonlyArray<Ast.DeclModifier> },
  keyword: string,
  inline: boolean
): Doc.Doc => Doc.concat(attributes(node, inline), Doc.text(Array.join([...(node.modifiers ?? []), keyword], " ")))

const inheritance = (node: { readonly inheritedTypes?: ReadonlyArray<Ast.Type> }): Doc.Doc =>
  Array.match(node.inheritedTypes ?? [], {
    onEmpty: () => Doc.empty,
    onNonEmpty: (types) => Doc.concat(Doc.text(": "), Doc.join(Array.map(types, type), Doc.text(", ")))
  })

const whereSuffix = (node: { readonly genericWhereClause?: Ast.GenericWhereClause }): Doc.Doc =>
  node.genericWhereClause === undefined ? Doc.empty : genericWhereClause(node.genericWhereClause)

const genericsSuffix = (node: { readonly genericParameterClause?: Ast.GenericParameterClause }): Doc.Doc =>
  node.genericParameterClause === undefined ? Doc.empty : genericParameterClause(node.genericParameterClause)

const parameterName = (name: CoreIdentifier.Identifier | "_"): string => (Predicate.isString(name) ? name : name.text)

const functionParameter = (node: Ast.FunctionParameter): Doc.Doc =>
  Doc.concat(
    attributes(node, true),
    Doc.text(parameterName(node.firstName)),
    Doc.text(node.secondName === undefined ? "" : ` ${node.secondName.text}`),
    Doc.text(": "),
    type(node.type),
    Doc.text(node.ellipsis === true ? "..." : ""),
    node.defaultValue === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expr(node.defaultValue))
  )

const parameters = (nodes: ReadonlyArray<Ast.FunctionParameter>): Doc.Doc =>
  Array.isReadonlyArrayEmpty(nodes) ? Doc.text("()") : list("(", Array.map(nodes, functionParameter), ")")

const signature = (node: Ast.FunctionDecl | Ast.InitializerDecl, head: Doc.Doc, returnType: Doc.Doc): Doc.Doc =>
  Doc.concat(
    head,
    genericsSuffix(node),
    parameters(node.parameters),
    node.effectSpecifiers === undefined ? Doc.empty : effectSpecifiers(node.effectSpecifiers),
    returnType,
    whereSuffix(node),
    node.body === undefined ? Doc.empty : Doc.concat(Doc.text(" "), codeBlock(node.body))
  )

const accessor = (node: Ast.AccessorDecl): Doc.Doc =>
  Doc.concat(
    attributes(node, true),
    Doc.text(node.modifier === undefined ? "" : `${node.modifier} `),
    Doc.text(node.accessorSpecifier),
    Doc.text(node.parameter === undefined ? "" : `(${node.parameter.text})`),
    node.effectSpecifiers === undefined ? Doc.empty : effectSpecifiers(node.effectSpecifiers),
    node.body === undefined ? Doc.empty : Doc.concat(Doc.text(" "), codeBlock(node.body))
  )

// Requirements without bodies print on one line, as `{ get set }`.
const accessorBlock = (accessors: NonNullable<Ast.PatternBinding["accessors"]>): Doc.Doc => {
  if ("statements" in accessors) {
    return codeBlock(accessors.statements)
  }
  const printed = Array.map(accessors, accessor)
  return Array.every(accessors, (accessorDecl) => accessorDecl.body === undefined)
    ? Doc.concat(Doc.text("{ "), Doc.join(printed, Doc.text(" ")), Doc.text(" }"))
    : Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(printed, Doc.hardline))),
        Doc.hardline,
        Doc.text("}")
      )
}

const patternBinding = (node: Ast.PatternBinding): Doc.Doc =>
  Doc.concat(
    pattern(node.pattern),
    node.typeAnnotation === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.typeAnnotation)),
    node.initializer === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expr(node.initializer)),
    node.accessors === undefined ? Doc.empty : Doc.concat(Doc.text(" "), accessorBlock(node.accessors))
  )

const enumCaseElement = (node: Ast.EnumCaseElement): Doc.Doc =>
  Doc.concat(
    Doc.text(node.name.text),
    node.parameters === undefined
      ? Doc.empty
      : Array.isReadonlyArrayEmpty(node.parameters)
        ? Doc.text("()")
        : list(
            "(",
            Array.map(node.parameters, (parameter) =>
              Doc.concat(
                Doc.text(
                  Array.join(
                    Array.map(
                      Array.filter([parameter.firstName, parameter.secondName], Predicate.isNotUndefined),
                      parameterName
                    ),
                    " "
                  )
                ),
                parameter.firstName === undefined ? Doc.empty : Doc.text(": "),
                type(parameter.type),
                parameter.defaultValue === undefined
                  ? Doc.empty
                  : Doc.concat(Doc.text(" = "), expr(parameter.defaultValue))
              )
            ),
            ")"
          ),
    node.rawValue === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expr(node.rawValue))
  )

const member = (node: Ast.Stmt | Ast.Decl): Doc.Doc => (isDeclNode(node) ? decl(node) : stmt(node))

const isDeclNode = (node: Ast.Stmt | Ast.Decl): node is Ast.Decl => node._tag.endsWith("Decl")

const nominal = (node: Ast.StructDecl | Ast.ClassDecl | Ast.EnumDecl, keyword: string): Doc.Doc =>
  Doc.concat(
    declHead(node, keyword, false),
    Doc.text(` ${node.name.text}`),
    genericsSuffix(node),
    inheritance(node),
    whereSuffix(node),
    Doc.text(" "),
    block(node.members, member)
  )

const declDoc = (node: Ast.Decl): Doc.Doc =>
  Match.valueTags(node, {
    ImportDecl: (importDecl) =>
      Doc.concat(
        declHead(importDecl, "import", true),
        Doc.text(importDecl.importKind === undefined ? "" : ` ${importDecl.importKind}`),
        Doc.text(
          ` ${Array.join(
            Array.map(importDecl.path, (identifier) => identifier.text),
            "."
          )}`
        )
      ),
    FunctionDecl: (functionDecl) =>
      signature(
        functionDecl,
        Doc.concat(declHead(functionDecl, "func", false), Doc.text(` ${functionDecl.name.text}`)),
        functionDecl.returnType === undefined ? Doc.empty : Doc.concat(Doc.text(" -> "), type(functionDecl.returnType))
      ),
    InitializerDecl: (initializerDecl) =>
      signature(
        initializerDecl,
        Doc.concat(declHead(initializerDecl, "init", false), Doc.text(initializerDecl.optionalMark ?? "")),
        Doc.empty
      ),
    VariableDecl: (variableDecl) =>
      Doc.concat(
        declHead(variableDecl, variableDecl.bindingSpecifier, true),
        Doc.text(" "),
        Doc.join(Array.map(variableDecl.bindings, patternBinding), Doc.text(", "))
      ),
    TypeAliasDecl: (typeAliasDecl) =>
      Doc.concat(
        declHead(typeAliasDecl, "typealias", false),
        Doc.text(` ${typeAliasDecl.name.text}`),
        genericsSuffix(typeAliasDecl),
        Doc.text(" = "),
        type(typeAliasDecl.type),
        whereSuffix(typeAliasDecl)
      ),
    AssociatedTypeDecl: (associatedTypeDecl) =>
      Doc.concat(
        declHead(associatedTypeDecl, "associatedtype", false),
        Doc.text(` ${associatedTypeDecl.name.text}`),
        inheritance(associatedTypeDecl),
        associatedTypeDecl.initializer === undefined
          ? Doc.empty
          : Doc.concat(Doc.text(" = "), type(associatedTypeDecl.initializer)),
        whereSuffix(associatedTypeDecl)
      ),
    EnumCaseDecl: (enumCaseDecl) =>
      Doc.concat(
        declHead(enumCaseDecl, "case", true),
        Doc.text(" "),
        Doc.join(Array.map(enumCaseDecl.elements, enumCaseElement), Doc.text(", "))
      ),
    StructDecl: (structDecl) => nominal(structDecl, "struct"),
    ClassDecl: (classDecl) => nominal(classDecl, "class"),
    EnumDecl: (enumDecl) => nominal(enumDecl, "enum"),
    ProtocolDecl: (protocolDecl) =>
      Doc.concat(
        declHead(protocolDecl, "protocol", false),
        Doc.text(` ${protocolDecl.name.text}`),
        protocolDecl.primaryAssociatedTypes === undefined
          ? Doc.empty
          : list(
              "<",
              Array.map(protocolDecl.primaryAssociatedTypes, (primaryAssociatedType) =>
                Doc.text(primaryAssociatedType.text)
              ),
              ">"
            ),
        inheritance(protocolDecl),
        whereSuffix(protocolDecl),
        Doc.text(" "),
        block(protocolDecl.members, member)
      ),
    ExtensionDecl: (extensionDecl) =>
      Doc.concat(
        declHead(extensionDecl, "extension", false),
        Doc.text(" "),
        type(extensionDecl.extendedType),
        inheritance(extensionDecl),
        whereSuffix(extensionDecl),
        Doc.text(" "),
        block(extensionDecl.members, member)
      )
  })

/**
 * Prints a declaration with its attributes, modifiers and comments.
 *
 * @since 0.0.0
 * @category printing
 */
export const decl = (node: Ast.Decl): Doc.Doc => withTrivia(node, declDoc(node))

/**
 * Prints a whole file. Pass the result to the core `SourceFile.make` to emit
 * it.
 *
 * @since 0.0.0
 * @category printing
 */
export const sourceFile = (node: Ast.SourceFile): Doc.Doc => withTrivia(node, spaced(node.items, member))

// Types -----------------------------------------------------------------------

// A comma-separated list between brackets: on one line when it fits,
// otherwise one item per line.
const list = (open: string, items: ReadonlyArray<Doc.Doc>, close: string): Doc.Doc =>
  Doc.enclose(Doc.join(items, Doc.concat(Doc.text(","), Doc.line)), Doc.text(open), Doc.text(close))

const genericArguments = (node: { readonly genericArguments?: ReadonlyArray<Ast.Type> }): Doc.Doc =>
  node.genericArguments === undefined ? Doc.empty : list("<", Array.map(node.genericArguments, type), ">")

// `Type` and `Protocol` after a dot would read as a metatype.
const memberName = (name: Ast.MemberType["name"]): string =>
  name.text === "Type" || name.text === "Protocol" ? `\`${name.text}\`` : name.text

// Types that bind loosely and need parentheses before a postfix `?`, `!` or
// `.Type`: `(() -> Void)?`, `(any P).Type`, `(A & B)?`.
const isLoose = (node: Ast.Type): boolean =>
  Predicate.isTagged(node, "FunctionType") ||
  Predicate.isTagged(node, "SomeOrAnyType") ||
  Predicate.isTagged(node, "CompositionType") ||
  Predicate.isTagged(node, "AttributedType") ||
  Predicate.isTagged(node, "PackExpansionType") ||
  Predicate.isTagged(node, "PackElementType")

const postfixBase = (node: Ast.Type): Doc.Doc =>
  isLoose(node) ? Doc.concat(Doc.text("("), type(node), Doc.text(")")) : type(node)

const tupleTypeElement = (node: Ast.TupleTypeElement): Doc.Doc => {
  const names = Array.filter([node.firstName, node.secondName], Predicate.isNotUndefined)
  const label = Array.match(names, {
    onEmpty: () => "",
    onNonEmpty: (all) => `${Array.map(all, (value) => (Predicate.isString(value) ? value : value.text)).join(" ")}: `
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
    node.arguments === undefined ? Doc.empty : list("(", Array.map(node.arguments, labeled), ")")
  )

/**
 * Prints a type.
 *
 * @since 0.0.0
 * @category printing
 */
export const type = (node: Ast.Type): Doc.Doc =>
  Match.valueTags(node, {
    IdentifierType: (identifierType) =>
      Doc.concat(
        Doc.text(Predicate.isString(identifierType.name) ? identifierType.name : identifierType.name.text),
        genericArguments(identifierType)
      ),
    MemberType: (memberType) =>
      Doc.concat(type(memberType.baseType), Doc.text(`.${memberName(memberType.name)}`), genericArguments(memberType)),
    OptionalType: (optionalType) => Doc.concat(postfixBase(optionalType.wrappedType), Doc.text("?")),
    ImplicitlyUnwrappedOptionalType: (optionalType) => Doc.concat(postfixBase(optionalType.wrappedType), Doc.text("!")),
    ArrayType: (arrayType) => Doc.concat(Doc.text("["), type(arrayType.element), Doc.text("]")),
    DictionaryType: (dictionaryType) =>
      Doc.concat(Doc.text("["), type(dictionaryType.key), Doc.text(": "), type(dictionaryType.value), Doc.text("]")),
    TupleType: (tupleType) => list("(", Array.map(tupleType.elements, tupleTypeElement), ")"),
    FunctionType: (functionType) =>
      Doc.group(
        Doc.concat(
          list("(", Array.map(functionType.parameters, tupleTypeElement), ")"),
          functionType.effectSpecifiers === undefined ? Doc.empty : effectSpecifiers(functionType.effectSpecifiers),
          Doc.text(" -> "),
          type(functionType.returnType)
        )
      ),
    CompositionType: (compositionType) => Doc.join(Array.map(compositionType.elements, type), Doc.text(" & ")),
    SomeOrAnyType: (someOrAnyType) =>
      Doc.concat(Doc.text(`${someOrAnyType.specifier} `), type(someOrAnyType.constraint)),
    MetatypeType: (metatypeType) =>
      Doc.concat(postfixBase(metatypeType.baseType), Doc.text(`.${metatypeType.metatypeSpecifier}`)),
    AttributedType: (attributedType) =>
      Doc.concat(
        ...Array.map(attributedType.specifiers ?? [], (specifier) => Doc.text(`${specifier} `)),
        ...Array.map(attributedType.attributes ?? [], (attr) => Doc.concat(attribute(attr), Doc.text(" "))),
        type(attributedType.baseType)
      ),
    PackExpansionType: (packExpansionType) =>
      Doc.concat(Doc.text("repeat "), type(packExpansionType.repetitionPattern)),
    PackElementType: (packElementType) => Doc.concat(Doc.text("each "), type(packElementType.pack))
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
    Array.map(node.parameters, (param) =>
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
            Array.map(node.requirements, (req) =>
              Doc.concat(
                type(req.leftType),
                Doc.text(Predicate.isTagged(req, "SameTypeRequirement") ? " == " : ": "),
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
  const depth = Array.reduce(Array.fromIterable(text.matchAll(/\/\*|\*\//g)), 0, (total, match) =>
    total < 0 ? total : match[0] === "/*" ? total + 1 : total - 1
  )
  return depth === 0
}

const prefixed = (opener: string, comment: Trivia.Comment): Doc.Doc =>
  Doc.join(
    Array.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? opener : `${opener} ${line}`)),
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
    LineComment: (lineComment) => prefixed("//", lineComment),
    DocComment: (docComment) => prefixed("///", docComment),
    BlockComment: (blockComment) =>
      isBalanced(blockComment.text)
        ? Doc.concat(
            Doc.text("/* "),
            Doc.join(Array.map(Trivia.lines(blockComment), Doc.text), Doc.hardline),
            Doc.text(" */")
          )
        : prefixed("//", blockComment)
  })

const isInline = (current: Trivia.Comment): boolean =>
  Predicate.isTagged(current, "BlockComment") && isBalanced(current.text)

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
  const leading = Array.map(trivia.leading, (current) => Doc.concat(comment(current), Doc.hardline))
  const trailing = Doc.concat(...Array.map(trivia.trailing, (current) => Doc.concat(Doc.text(" "), comment(current))))
  return Doc.concat(
    ...leading,
    doc,
    Array.every(trivia.trailing, isInline) ? trailing : Doc.concat(Doc.lineSuffix(trailing), Doc.breakParent)
  )
}
