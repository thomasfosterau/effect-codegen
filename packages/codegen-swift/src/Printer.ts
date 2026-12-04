/**
 * Prints Swift syntax nodes as `Doc`s, which the core `Printer` lays out.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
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

const declName = (name: Ast.DeclName): string => (P.isString(name) ? name : name.text)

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
  (P.isTagged(node, "IntegerLiteralExpr") && node.value.value < 0n) ||
  (P.isTagged(node, "FloatLiteralExpr") && (node.value.value < 0 || Object.is(node.value.value, -0)))

const precedenceOf = (node: Ast.Expr): Precedence.Operator =>
  isNegative(node)
    ? prefix
    : Match.valueTags(node, {
        InfixOperatorExpr: (e) => infixOperators[e.operator],
        TernaryExpr: () => ternary,
        AsExpr: () => casting,
        IsExpr: () => casting,
        TryExpr: () => covering,
        AwaitExpr: () => covering,
        IfExpr: () => covering,
        SwitchExpr: () => covering,
        PrefixOperatorExpr: () => prefix,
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
  if (op.associativity === "left" && P.isTagged(left, "InfixOperatorExpr") && infixOperators[left.operator] === op) {
    const [first, rest] = leftChain(left)
    return [first, Arr.append(rest, [node.operator, node.rightOperand] as const)]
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
          ...Arr.map(rest, ([operator, right]) =>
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
  P.isTagged(node, "MemberAccessExpr") ||
  P.isTagged(node, "FunctionCallExpr") ||
  P.isTagged(node, "SubscriptCallExpr") ||
  P.isTagged(node, "ForceUnwrapExpr") ||
  P.isTagged(node, "OptionalChainingExpr")

// Whether a member access on `base` may break onto its own line: after a
// call or subscript, as in a SwiftUI modifier chain.
const breaksBefore = (base: Ast.Expr): boolean =>
  P.isTagged(base, "FunctionCallExpr") ||
  P.isTagged(base, "SubscriptCallExpr") ||
  (P.isTagged(base, "ForceUnwrapExpr") && breaksBefore(base.expression)) ||
  (P.isTagged(base, "OptionalChainingExpr") && breaksBefore(base.expression))

const chainBase = (base: Ast.Expr): Doc.Doc => (isChainLink(base) ? chain(base) : operand(postfix, base, "left"))

const trailingClosures = (node: Ast.FunctionCallExpr): Doc.Doc =>
  node.trailingClosure === undefined
    ? Doc.empty
    : Doc.concat(
        Doc.text(" "),
        closure(node.trailingClosure),
        ...Arr.map(node.additionalTrailingClosures ?? [], (c) =>
          Doc.concat(Doc.text(` ${c.label.text}: `), closure(c.closure))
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
    MemberAccessExpr: (e) =>
      e.base === undefined
        ? Doc.text(`.${declName(e.declName)}`)
        : Doc.concat(
            chainBase(e.base),
            breaksBefore(e.base) ? Doc.indent(Doc.softline) : Doc.empty,
            Doc.text(`.${declName(e.declName)}`)
          ),
    FunctionCallExpr: (e) =>
      Doc.concat(
        chainBase(e.calledExpression),
        Arr.isReadonlyArrayEmpty(e.arguments) && e.trailingClosure !== undefined
          ? Doc.empty
          : list("(", Arr.map(e.arguments, labeled), ")"),
        trailingClosures(e)
      ),
    SubscriptCallExpr: (e) => Doc.concat(chainBase(e.calledExpression), list("[", Arr.map(e.arguments, labeled), "]")),
    ForceUnwrapExpr: (e) => Doc.concat(chainBase(e.expression), Doc.text("!")),
    OptionalChainingExpr: (e) => Doc.concat(chainBase(e.expression), Doc.text("?"))
  })

const closureParameter = (node: Ast.ClosureParameter): Doc.Doc =>
  Doc.concat(
    Doc.text(P.isString(node.firstName) ? node.firstName : node.firstName.text),
    Doc.text(node.secondName === undefined ? "" : ` ${node.secondName.text}`),
    node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.type))
  )

const closureSignature = (node: Ast.ClosureSignature): Doc.Doc => {
  const parameters = node.parameters ?? []
  const parenthesized = node.parenthesized === true || Arr.some(parameters, (p) => p.type !== undefined)
  const parts = Arr.filter(
    [
      ...Arr.map(node.attributes ?? [], attribute),
      node.capture === undefined
        ? Doc.empty
        : list(
            "[",
            Arr.map(node.capture, (c) =>
              Doc.concat(
                Doc.text(`${c.specifier === undefined ? "" : `${c.specifier} `}${declName(c.name)}`),
                c.initializer === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expr(c.initializer))
              )
            ),
            "]"
          ),
      Doc.concat(
        parenthesized
          ? list("(", Arr.map(parameters, closureParameter), ")")
          : Doc.join(Arr.map(parameters, closureParameter), Doc.text(", ")),
        node.effectSpecifiers === undefined ? Doc.empty : effectSpecifiers(node.effectSpecifiers),
        node.returnType === undefined ? Doc.empty : Doc.concat(Doc.text(" -> "), type(node.returnType))
      )
    ],
    (doc) => !P.isTagged(doc, "Empty")
  )
  return Doc.concat(Doc.join(parts, Doc.text(" ")), Doc.text(" in"))
}

const closure = (node: Ast.ClosureExpr): Doc.Doc => {
  const signature =
    node.signature === undefined ? Doc.empty : Doc.concat(Doc.text(" "), closureSignature(node.signature))
  if (Arr.isReadonlyArrayEmpty(node.statements)) {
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

const keyPathComponent = (node: Ast.KeyPathComponent, i: number): Doc.Doc =>
  Match.valueTags(node, {
    KeyPathPropertyComponent: (c) => Doc.text(`${i === 0 ? "" : "."}${declName(c.declName)}`),
    KeyPathOptionalComponent: (c) => Doc.text(c.questionOrExclamationMark),
    KeyPathSubscriptComponent: (c) => list("[", Arr.map(c.arguments, labeled), "]")
  })

// Whether `node` holds a closure outside any brackets, which in a condition
// would be read as the statement's body.
const hasTrailingClosure = (node: Ast.Expr): boolean =>
  Match.valueTags(node, {
    ClosureExpr: () => true,
    IfExpr: () => true,
    SwitchExpr: () => true,
    FunctionCallExpr: (e) => e.trailingClosure !== undefined || hasTrailingClosure(e.calledExpression),
    MemberAccessExpr: (e) => e.base !== undefined && hasTrailingClosure(e.base),
    SubscriptCallExpr: (e) => hasTrailingClosure(e.calledExpression),
    ForceUnwrapExpr: (e) => hasTrailingClosure(e.expression),
    OptionalChainingExpr: (e) => hasTrailingClosure(e.expression),
    PrefixOperatorExpr: (e) => hasTrailingClosure(e.expression),
    InfixOperatorExpr: (e) => hasTrailingClosure(e.leftOperand) || hasTrailingClosure(e.rightOperand),
    TernaryExpr: (e) =>
      hasTrailingClosure(e.condition) || hasTrailingClosure(e.thenExpression) || hasTrailingClosure(e.elseExpression),
    AsExpr: (e) => hasTrailingClosure(e.expression),
    IsExpr: (e) => hasTrailingClosure(e.expression),
    TryExpr: (e) => hasTrailingClosure(e.expression),
    AwaitExpr: (e) => hasTrailingClosure(e.expression),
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
      printString(lit, (segment) => Doc.join(Arr.map(segment.expressions, labeled), Doc.text(", "))),
    MemberAccessExpr: (e) => Doc.group(chain(e)),
    FunctionCallExpr: (e) => Doc.group(chain(e)),
    SubscriptCallExpr: (e) => Doc.group(chain(e)),
    ForceUnwrapExpr: (e) => Doc.group(chain(e)),
    OptionalChainingExpr: (e) => Doc.group(chain(e)),
    PrefixOperatorExpr: (e) =>
      // `- -x` would lex as `--x`, so a prefix operand of a prefix operator is parenthesised too.
      Doc.concat(
        Doc.text(e.operator),
        precedenceOf(e.expression).precedence <= prefix.precedence ? parens(expr(e.expression)) : expr(e.expression)
      ),
    InfixOperatorExpr: infix,
    TernaryExpr: (e) =>
      Doc.group(
        Doc.concat(
          operand(ternary, e.condition, "left"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.text("? "),
              // The middle operand is bracketed by `?` and `:`, so only assignment needs parentheses.
              precedenceOf(e.thenExpression).precedence <= assignment.precedence
                ? parens(expr(e.thenExpression))
                : expr(e.thenExpression),
              Doc.line,
              Doc.text(": "),
              operand(ternary, e.elseExpression, "right")
            )
          )
        )
      ),
    AsExpr: (e) =>
      Doc.concat(
        operand(casting, e.expression, "left"),
        Doc.text(` as${e.questionOrExclamationMark ?? ""} `),
        type(e.type)
      ),
    IsExpr: (e) => Doc.concat(operand(casting, e.expression, "left"), Doc.text(" is "), type(e.type)),
    TryExpr: (e) => Doc.concat(Doc.text(`try${e.questionOrExclamationMark ?? ""} `), expr(e.expression)),
    // Swift wants `try` before `await`, so `await` over `try` keeps the `try` in parentheses.
    AwaitExpr: (e) =>
      Doc.concat(
        Doc.text("await "),
        P.isTagged(e.expression, "TryExpr") ? parens(expr(e.expression)) : expr(e.expression)
      ),
    ArrayExpr: (e) => list("[", Arr.map(e.elements, expr), "]"),
    DictionaryExpr: (e) =>
      Arr.isReadonlyArrayEmpty(e.elements)
        ? Doc.text("[:]")
        : list(
            "[",
            Arr.map(e.elements, (el) => Doc.concat(expr(el.key), Doc.text(": "), expr(el.value))),
            "]"
          ),
    TupleExpr: (e) => list("(", Arr.map(e.elements, labeled), ")"),
    DiscardAssignmentExpr: () => Doc.text("_"),
    KeyPathExpr: (e) =>
      Doc.concat(
        Doc.text("\\"),
        e.root === undefined ? Doc.empty : type(e.root),
        Doc.text(P.isTagged(Arr.headNonEmpty(e.components), "KeyPathPropertyComponent") ? "." : ""),
        ...Arr.map(e.components, keyPathComponent)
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
    IdentifierPattern: (p) => Doc.text(p.identifier.text),
    WildcardPattern: () => Doc.text("_"),
    TuplePattern: tuplePattern,
    ValueBindingPattern: (p) => Doc.concat(Doc.text(`${p.bindingSpecifier} `), pattern(p.pattern)),
    EnumCasePattern: (p) =>
      Doc.concat(
        p.type === undefined ? Doc.empty : type(p.type),
        Doc.text(`.${p.caseName.text}`),
        p.associatedValues === undefined ? Doc.empty : tuplePattern(p.associatedValues)
      ),
    OptionalPattern: (p) => Doc.concat(pattern(p.subPattern), Doc.text("?")),
    IsTypePattern: (p) => Doc.concat(Doc.text("is "), type(p.type)),
    AsTypePattern: (p) => Doc.concat(pattern(p.pattern), Doc.text(" as "), type(p.type)),
    ExpressionPattern: (p) => expr(p.expression)
  })

const tuplePattern = (node: Ast.TuplePattern): Doc.Doc =>
  list(
    "(",
    Arr.map(node.elements, (el) =>
      Doc.concat(Doc.text(el.label === undefined ? "" : `${el.label.text}: `), pattern(el.pattern))
    ),
    ")"
  )

// Statements --------------------------------------------------------------------

const statements = (nodes: ReadonlyArray<Ast.Stmt>): Doc.Doc => Doc.join(Arr.map(nodes, stmt), Doc.hardline)

/**
 * Prints statements between braces, one per line, or `{}` when there are
 * none.
 *
 * @since 0.0.0
 * @category printing
 */
export const codeBlock = (nodes: ReadonlyArray<Ast.Stmt>): Doc.Doc =>
  Arr.isReadonlyArrayEmpty(nodes)
    ? Doc.text("{}")
    : Doc.concat(Doc.text("{"), Doc.indent(Doc.concat(Doc.hardline, statements(nodes))), Doc.hardline, Doc.text("}"))

const condition = (node: Ast.ConditionElement): Doc.Doc =>
  P.isTagged(node, "OptionalBindingCondition")
    ? Doc.concat(
        Doc.text(`${node.bindingSpecifier} `),
        pattern(node.pattern),
        node.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.type)),
        node.initializer === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), conditionExpr(node.initializer))
      )
    : P.isTagged(node, "MatchingPatternCondition")
      ? Doc.concat(Doc.text("case "), pattern(node.pattern), Doc.text(" = "), conditionExpr(node.initializer))
      : conditionExpr(node)

// `keyword conditions `, with the conditions one per line when they don't fit.
const conditions = (keyword: string, nodes: ReadonlyArray<Ast.ConditionElement>): Doc.Doc =>
  Doc.group(
    Doc.concat(
      Doc.text(`${keyword} `),
      Doc.align(Doc.join(Arr.map(nodes, condition), Doc.concat(Doc.text(","), Doc.line))),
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
          P.isTagged(elseBody, "IfExpr") ? ifExpr(elseBody) : codeBlock(elseBody.statements)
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
                Arr.map(node.items, (item) => Doc.concat(pattern(item.pattern), whereClause(item))),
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
    Arr.isReadonlyArrayEmpty(node.cases)
      ? Doc.text(" {}")
      : Doc.concat(
          Doc.text(" {"),
          Doc.hardline,
          Doc.join(Arr.map(node.cases, switchCase), Doc.hardline),
          Doc.hardline,
          Doc.text("}")
        )
  )
}

const catchClause = (node: Ast.CatchClause): Doc.Doc =>
  Doc.concat(
    Doc.text(" catch "),
    Doc.join(
      Arr.map(node.catchItems, (item) => Doc.concat(pattern(item.pattern), whereClause(item))),
      Doc.text(", ")
    ),
    Arr.isReadonlyArrayEmpty(node.catchItems) ? Doc.empty : Doc.text(" "),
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
      ExpressionStmt: (s) => expr(s.expression),
      GuardStmt: (s) => Doc.concat(conditions("guard", s.conditions), Doc.text("else "), codeBlock(s.body)),
      ForStmt: (s) =>
        Doc.concat(
          Doc.text(`for ${s.try === true ? "try " : ""}${s.await === true ? "await " : ""}`),
          pattern(s.pattern),
          s.type === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(s.type)),
          Doc.text(" in "),
          conditionExpr(s.sequence),
          whereClause(s),
          Doc.text(" "),
          codeBlock(s.body)
        ),
      WhileStmt: (s) => Doc.concat(conditions("while", s.conditions), codeBlock(s.body)),
      RepeatStmt: (s) => Doc.concat(Doc.text("repeat "), codeBlock(s.body), Doc.text(" while "), expr(s.condition)),
      ReturnStmt: (s) =>
        s.expression === undefined ? Doc.text("return") : Doc.concat(Doc.text("return "), expr(s.expression)),
      ThrowStmt: (s) => Doc.concat(Doc.text("throw "), expr(s.expression)),
      DeferStmt: (s) => Doc.concat(Doc.text("defer "), codeBlock(s.body)),
      DoStmt: (s) => Doc.concat(Doc.text("do "), codeBlock(s.body), ...Arr.map(s.catchClauses, catchClause)),
      BreakStmt: (s) => Doc.text(`break${labelSuffix(s)}`),
      ContinueStmt: (s) => Doc.text(`continue${labelSuffix(s)}`),
      FallThroughStmt: () => Doc.text("fallthrough"),
      LabeledStmt: (s) => Doc.concat(Doc.text(`${s.label.text}: `), stmt(s.statement))
    })
  )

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

const prefixed = (opener: string, comment: Trivia.Comment): Doc.Doc =>
  Doc.join(
    Arr.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? opener : `${opener} ${line}`)),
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
