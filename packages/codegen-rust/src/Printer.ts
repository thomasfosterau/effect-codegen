/**
 * Prints Rust syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
import type * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import type * as Ast from "./Ast.ts"
import * as lit from "./internal/lit.ts"

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * Prints an identifier as written in source, raw (`r#type`) where needed.
 *
 * @since 0.0.0
 * @category names
 */
export const ident = (id: Identifier.Identifier): Doc.Doc => Doc.text(id.text)

const identOrKeyword = (id: Identifier.Identifier | string): Doc.Doc =>
  Predicate.isString(id) ? Doc.text(id) : ident(id)

/**
 * @since 0.0.0
 * @category names
 */
export const lifetime = (node: Ast.Lifetime): Doc.Doc => Doc.concat(Doc.text("'"), identOrKeyword(node.ident))

/**
 * Where a path is written. Generic arguments in an expression path need a
 * turbofish (`Vec::<u8>::new`); in a type they don't (`Vec<u8>`).
 *
 * @since 0.0.0
 * @category names
 */
export type PathStyle = "type" | "expr"

/**
 * Prints a path in a type, or in an expression with `style: "expr"`.
 *
 * @since 0.0.0
 * @category names
 */
export const path = (node: Ast.Path, style: PathStyle = "type"): Doc.Doc =>
  Doc.concat(node.leadingColon ? Doc.text("::") : Doc.empty, segments(node, style))

const segments = (node: Ast.Path, style: PathStyle): Doc.Doc =>
  Doc.join(
    Array.map(node.segments, (segment) =>
      Doc.concat(
        identOrKeyword(segment.ident),
        segment.arguments === undefined ? Doc.empty : pathArguments(segment.arguments, style)
      )
    ),
    Doc.text("::")
  )

// `<T as Trait>::rest`: the rest of the path never has a leading `::`.
const qualifiedPath = (node: { readonly qself?: Ast.QSelf; readonly path: Ast.Path }, style: PathStyle): Doc.Doc =>
  node.qself === undefined
    ? path(node.path, style)
    : Doc.concat(
        Doc.text("<"),
        type(node.qself.ty),
        node.qself.trait === undefined ? Doc.empty : Doc.concat(Doc.text(" as "), path(node.qself.trait)),
        Doc.text(">::"),
        segments(node.path, style)
      )

// ---------------------------------------------------------------------------
// Literals
// ---------------------------------------------------------------------------

const preferRaw = (prefer: boolean, prefix: string, value: string, cooked: () => string): string =>
  prefer ? Option.getOrElse(lit.raw(prefix, value), cooked) : cooked()

const asciiText = (bytes: ReadonlyArray<number>): Option.Option<string> =>
  Array.every(bytes, (byte) => byte < 0x80)
    ? Option.some(Array.map(bytes, (byte) => String.fromCharCode(byte)).join(""))
    : Option.none()

const litText: (node: Ast.Lit) => string = Match.type<Ast.Lit>().pipe(
  Match.tagsExhaustive({
    LitStr: (node) => preferRaw(node.raw === true, "r", node.value.value, () => lit.str(node.value.value)),
    LitByteStr: (node) => {
      const cooked = () => lit.byteStr(node.value)
      return node.raw === true
        ? Option.getOrElse(
            Option.flatMap(asciiText(node.value), (text) => lit.raw("br", text)),
            cooked
          )
        : cooked()
    },
    LitCStr: (node) => preferRaw(node.raw === true, "cr", node.value.value, () => `c${lit.str(node.value.value)}`),
    LitByte: (node) => lit.byte(node.value),
    LitChar: (node) => lit.charLit(node.value.value),
    LitInt: (node) => `${lit.int(node.value.value, node.base ?? "decimal")}${node.suffix ?? ""}`,
    LitFloat: (node) => `${lit.float(node.value.value)}${node.suffix ?? ""}`,
    LitBool: (node) => (node.value ? "true" : "false")
  })
)

/**
 * Prints a literal. Strings and characters are escaped so they read back as
 * the same value; integers print in their `base` (hex digits upper case).
 *
 * @since 0.0.0
 * @category literals
 */
export const literal = (node: Ast.Lit): Doc.Doc => Doc.text(litText(node))

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

const commentLines = (marker: string, comment: Trivia.Comment): Doc.Doc =>
  Doc.join(
    Array.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? marker : `${marker} ${line}`)),
    Doc.hardline
  )

// Block comments nest in Rust, so `/* a /* b */ c */` is one comment. Text
// whose delimiters don't balance would end the comment early, or never.
const isBalanced = (text: string): boolean => {
  const final = Array.reduce(globalThis.Array.from(text.matchAll(/\/\*|\*\//g)), 0, (depth, [token]) =>
    depth < 0 ? depth : depth + (token === "/*" ? 1 : -1)
  )
  return final === 0
}

const comment: (node: Trivia.Comment) => Doc.Doc = Match.type<Trivia.Comment>().pipe(
  Match.tagsExhaustive({
    LineComment: (node) => commentLines("//", node),
    BlockComment: (node) =>
      isBalanced(node.text)
        ? Doc.concat(Doc.text("/* "), Doc.join(Array.map(Trivia.lines(node), Doc.text), Doc.hardline), Doc.text(" */"))
        : commentLines("//", node),
    DocComment: (node) => commentLines("///", node)
  })
)

// A trailing comment shares the line with code, so it must not swallow what
// follows: line comments go to the end of the line, and a doc comment, which
// would document the next item, prints as a plain line comment.
const trailingComment: (node: Trivia.Comment) => Doc.Doc = Match.type<Trivia.Comment>().pipe(
  Match.tagsExhaustive({
    LineComment: (node) => Doc.concat(Doc.lineSuffix(Doc.concat(Doc.text(" "), comment(node))), Doc.breakParent),
    BlockComment: (node) =>
      isBalanced(node.text) && !node.text.includes("\n")
        ? Doc.concat(Doc.text(" "), comment(node))
        : trailingComment(new Trivia.LineComment({ text: node.text.replaceAll(/\r\n|\r|\n/g, " ") })),
    DocComment: (node) => trailingComment(new Trivia.BlockComment({ text: node.text }))
  })
)

/**
 * Prints the comments a node carries around its document: leading comments each on
 * their own line above it, outer doc comments as `///`, and trailing ones
 * after it on the same line. Block comments whose `/*` and `*\/` don't
 * balance print as line comments instead.
 *
 * @since 0.0.0
 * @category comments
 */
export const withTrivia = (doc: Doc.Doc, node: { readonly trivia?: Trivia.Trivia }): Doc.Doc =>
  Option.match(Option.fromUndefinedOr(node.trivia), {
    onNone: () => doc,
    onSome: (trivia) =>
      Doc.concat(
        ...Array.map(trivia.leading, (leading) => Doc.concat(comment(leading), Doc.hardline)),
        doc,
        ...Array.map(trivia.trailing, trailingComment)
      )
  })

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

// A comma-separated list in brackets: on one line when it fits, otherwise one
// item per line with a trailing comma.
const list = (open: string, close: string, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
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

const plusSeparated = (items: ReadonlyArray<Doc.Doc>): Doc.Doc => Doc.join(items, Doc.text(" + "))

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

// Where an expression sits, for the two places Rust's grammar depends on
// more than precedence. `noStruct`: an `if`/`while`/`match`/`for` head, where
// `S {` would open the body, so struct literals need parentheses.
// `stmtStart`: the start of a statement or match arm, where a block-like
// expression ends the statement, so `match x {} - 1` needs parentheses
// around the `match`.
interface Context {
  readonly noStruct: boolean
  readonly stmtStart: boolean
}

const plain: Context = { noStruct: false, stmtStart: false }
const condition: Context = { noStruct: true, stmtStart: false }
const statement: Context = { noStruct: false, stmtStart: true }

// Binding strength, loosest first, following the Rust Reference's table.
const ops = {
  jump: Precedence.make(0, "right"),
  assign: Precedence.make(1, "right"),
  range: Precedence.make(2, "none"),
  or: Precedence.make(3, "left"),
  and: Precedence.make(4, "left"),
  // `let` binds tighter than `&&` and `||`, so let chains need no parentheses.
  let: Precedence.make(4.5, "none"),
  compare: Precedence.make(5, "none"),
  bitOr: Precedence.make(6, "left"),
  bitXor: Precedence.make(7, "left"),
  bitAnd: Precedence.make(8, "left"),
  shift: Precedence.make(9, "left"),
  additive: Precedence.make(10, "left"),
  multiplicative: Precedence.make(11, "left"),
  cast: Precedence.make(12, "left"),
  prefix: Precedence.make(13, "right"),
  postfix: Precedence.make(14, "left"),
  primary: Precedence.make(15, "none")
} as const

const binOps: Record<Ast.BinOp, Precedence.Operator> = {
  "||": ops.or,
  "&&": ops.and,
  "==": ops.compare,
  "!=": ops.compare,
  "<": ops.compare,
  "<=": ops.compare,
  ">": ops.compare,
  ">=": ops.compare,
  "|": ops.bitOr,
  "^": ops.bitXor,
  "&": ops.bitAnd,
  "<<": ops.shift,
  ">>": ops.shift,
  "+": ops.additive,
  "-": ops.additive,
  "*": ops.multiplicative,
  "/": ops.multiplicative,
  "%": ops.multiplicative,
  "+=": ops.assign,
  "-=": ops.assign,
  "*=": ops.assign,
  "/=": ops.assign,
  "%=": ops.assign,
  "^=": ops.assign,
  "&=": ops.assign,
  "|=": ops.assign,
  "<<=": ops.assign,
  ">>=": ops.assign
}

const operator = (node: Ast.Expr): Precedence.Operator =>
  Match.valueTags(node, {
    ExprAssign: () => ops.assign,
    ExprBinary: (exprBinary) => binOps[exprBinary.op],
    ExprBreak: () => ops.jump,
    ExprCast: () => ops.cast,
    ExprClosure: () => ops.jump,
    ExprLet: () => ops.let,
    ExprRange: () => ops.range,
    ExprRawAddr: () => ops.prefix,
    ExprReference: () => ops.prefix,
    ExprReturn: () => ops.jump,
    ExprUnary: () => ops.prefix,
    ExprAwait: () => ops.postfix,
    ExprCall: () => ops.postfix,
    ExprField: () => ops.postfix,
    ExprIndex: () => ops.postfix,
    ExprMethodCall: () => ops.postfix,
    ExprTry: () => ops.postfix,
    ExprArray: () => ops.primary,
    ExprAsync: () => ops.primary,
    ExprBlock: () => ops.primary,
    ExprConst: () => ops.primary,
    ExprContinue: () => ops.primary,
    ExprForLoop: () => ops.primary,
    ExprIf: () => ops.primary,
    ExprInfer: () => ops.primary,
    ExprLit: () => ops.primary,
    ExprLoop: () => ops.primary,
    ExprMacro: () => ops.primary,
    ExprMatch: () => ops.primary,
    ExprPath: () => ops.primary,
    ExprRepeat: () => ops.primary,
    ExprStruct: () => ops.primary,
    ExprTuple: () => ops.primary,
    ExprUnsafe: () => ops.primary,
    ExprWhile: () => ops.primary
  })

// Expressions that end a statement when one starts with them.
const blockLikeTags = [
  "ExprBlock",
  "ExprConst",
  "ExprForLoop",
  "ExprIf",
  "ExprLoop",
  "ExprMatch",
  "ExprUnsafe",
  "ExprWhile"
] as const

const isBlockLike = (node: Ast.Expr): boolean => Array.some(blockLikeTags, (tag) => Predicate.isTagged(node, tag))

const parens = (doc: Doc.Doc): Doc.Doc => Doc.concat(Doc.text("("), doc, Doc.text(")"))

// Prints `child` as an operand on `side` of `parent`, parenthesised when
// precedence needs it. Parentheses reset the context: inside them, neither
// struct literals nor block-like expressions are ambiguous.
const operand = (
  parent: Precedence.Operator,
  child: Ast.Expr,
  side: Precedence.Side,
  ctx: Context,
  force = false
): Doc.Doc =>
  force || Precedence.needsParens(parent, operator(child), side)
    ? parens(exprIn(child, plain))
    : exprIn(child, side === "left" ? ctx : { ...ctx, stmtStart: false })

// `a as T < b` reads `T<` as the start of generic arguments, so a left operand
// of `<` or `<<` ending in a cast needs parentheses.
const endsWithCast = (node: Ast.Expr): boolean =>
  Predicate.isTagged(node, "ExprCast") ||
  (Predicate.isTagged(node, "ExprBinary") &&
    binOps[node.op].precedence > ops.compare.precedence &&
    endsWithCast(node.right))

// `let … else` can't follow an initialiser that ends in `}`.
const endsWithBrace = (node: Ast.Expr): boolean =>
  isBlockLike(node) ||
  Match.valueTags(node, {
    ExprStruct: () => true,
    ExprAsync: () => true,
    ExprMacro: (exprMacro) => exprMacro.mac.delimiter === "brace",
    ExprClosure: (exprClosure) => endsWithBrace(exprClosure.body),
    ExprReturn: (exprReturn) => exprReturn.expr !== undefined && endsWithBrace(exprReturn.expr),
    ExprBreak: (exprBreak) => exprBreak.expr !== undefined && endsWithBrace(exprBreak.expr),
    ExprBinary: (exprBinary) => endsWithBrace(exprBinary.right),
    ExprAssign: (exprAssign) => endsWithBrace(exprAssign.right),
    ExprRange: (exprRange) => exprRange.end !== undefined && endsWithBrace(exprRange.end),
    ExprUnary: (exprUnary) => endsWithBrace(exprUnary.expr),
    ExprReference: (exprReference) => endsWithBrace(exprReference.expr),
    ExprRawAddr: (exprRawAddr) => endsWithBrace(exprRawAddr.expr),
    ExprLet: (exprLet) => endsWithBrace(exprLet.expr),
    ExprArray: () => false,
    ExprAwait: () => false,
    ExprBlock: () => true,
    ExprCall: () => false,
    ExprCast: () => false,
    ExprConst: () => true,
    ExprContinue: () => false,
    ExprField: () => false,
    ExprForLoop: () => true,
    ExprIf: () => true,
    ExprIndex: () => false,
    ExprInfer: () => false,
    ExprLit: () => false,
    ExprLoop: () => true,
    ExprMatch: () => true,
    ExprMethodCall: () => false,
    ExprPath: () => false,
    ExprRepeat: () => false,
    ExprTry: () => false,
    ExprTuple: () => false,
    ExprUnsafe: () => true,
    ExprWhile: () => true
  })

const labelled = (node: { readonly label?: Ast.Lifetime }, doc: Doc.Doc): Doc.Doc =>
  node.label === undefined ? doc : Doc.concat(lifetime(node.label), Doc.text(": "), doc)

const keywordWith = (keyword: string, node: { readonly label?: Ast.Lifetime }, value: Doc.Doc): Doc.Doc =>
  Doc.concat(
    Doc.text(keyword),
    node.label === undefined ? Doc.empty : Doc.concat(Doc.text(" "), lifetime(node.label)),
    value
  )

const member = (node: Ast.Member): Doc.Doc => (Predicate.isNumber(node) ? Doc.text(String(node)) : ident(node))

const callArgs = (nodes: ReadonlyArray<Ast.Expr>): Doc.Doc => list("(", ")", Array.map(nodes, expr))

const tupleOf = (docs: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  docs.length === 1 ? Doc.concat(Doc.text("("), docs[0] ?? Doc.empty, Doc.text(",)")) : list("(", ")", docs)

const isShorthandValue = (field: Ast.FieldValue): boolean =>
  !Predicate.isNumber(field.member) &&
  Predicate.isTagged(field.expr, "ExprPath") &&
  field.expr.qself === undefined &&
  !field.expr.path.leadingColon &&
  field.expr.path.segments.length === 1 &&
  field.expr.path.segments[0].arguments === undefined &&
  !Predicate.isString(field.expr.path.segments[0].ident) &&
  field.expr.path.segments[0].ident.name === field.member.name

const fieldValue = (field: Ast.FieldValue): Doc.Doc =>
  isShorthandValue(field) ? member(field.member) : Doc.concat(member(field.member), Doc.text(": "), expr(field.expr))

// `Name { a, b: c, ..rest }` on one line when it fits.
const braced = (head: Doc.Doc, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(items)
    ? Doc.group(
        Doc.concat(
          head,
          Doc.text(" {"),
          Doc.indent(
            Doc.concat(Doc.line, Doc.join(items, Doc.concat(Doc.text(","), Doc.line)), Doc.ifBreak(Doc.text(",")))
          ),
          Doc.line,
          Doc.text("}")
        )
      )
    : Doc.concat(head, Doc.text(" {}"))

const structLit = (node: Ast.ExprStruct): Doc.Doc =>
  braced(qualifiedPath(node, "expr"), [
    ...Array.map(node.fields, fieldValue),
    ...(node.rest === undefined ? [] : [Doc.concat(Doc.text(".."), expr(node.rest))])
  ])

const closureParam = (param: Ast.ClosureParam): Doc.Doc =>
  Doc.concat(
    Predicate.isTagged(param.pat, "PatOr") ? parens(pat(param.pat)) : pat(param.pat),
    param.ty === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(param.ty))
  )

const closure = (node: Ast.ExprClosure, ctx: Context): Doc.Doc => {
  const params = Array.isReadonlyArrayNonEmpty(node.inputs)
    ? Doc.group(
        Doc.concat(Doc.text("|"), Doc.join(Array.map(node.inputs, closureParam), Doc.text(", ")), Doc.text("|"))
      )
    : Doc.text("||")
  // A return type needs a block body.
  const body =
    node.output !== undefined && !Predicate.isTagged(node.body, "ExprBlock")
      ? blockOf([statementExpr(node.body)])
      : exprIn(node.body, { ...ctx, stmtStart: false })
  return Doc.concat(
    node.asyncness === true ? Doc.text("async ") : Doc.empty,
    node.capture === true ? Doc.text("move ") : Doc.empty,
    params,
    node.output === undefined ? Doc.empty : Doc.concat(Doc.text(" -> "), typeNoPlus(node.output)),
    Doc.text(" "),
    body
  )
}

const ifExpr = (node: Ast.ExprIf): Doc.Doc =>
  Doc.concat(
    Doc.text("if "),
    exprIn(node.cond, condition),
    Doc.text(" "),
    block(node.thenBranch),
    node.elseBranch === undefined
      ? Doc.empty
      : Doc.concat(
          Doc.text(" else "),
          Predicate.isTagged(node.elseBranch, "Block") ? block(node.elseBranch) : ifExpr(node.elseBranch)
        )
  )

const arm = (node: Ast.Arm): Doc.Doc =>
  withTrivia(
    Doc.concat(
      pat(node.pat),
      node.guard === undefined ? Doc.empty : Doc.concat(Doc.text(" if "), expr(node.guard)),
      Doc.text(" =>"),
      // A block-like body starts on the arm's line; anything else moves to
      // the next line when it doesn't fit.
      isBlockLike(node.body)
        ? Doc.concat(Doc.text(" "), statementExpr(node.body))
        : Doc.group(Doc.indent(Doc.concat(Doc.line, statementExpr(node.body)))),
      Predicate.isTagged(node.body, "ExprBlock") && node.body.label === undefined ? Doc.empty : Doc.text(",")
    ),
    node
  )

const binary = (node: Ast.ExprBinary, ctx: Context): Doc.Doc => {
  const op = binOps[node.op]
  const castBeforeAngle = (node.op === "<" || node.op === "<<") && endsWithCast(node.left)
  return Doc.group(
    Doc.concat(
      operand(op, node.left, "left", ctx, castBeforeAngle),
      Doc.text(` ${node.op}`),
      Doc.indent(Doc.concat(Doc.line, operand(op, node.right, "right", ctx)))
    )
  )
}

const prefixed = (prefix: string, operandExpr: Ast.Expr, ctx: Context): Doc.Doc =>
  Doc.concat(Doc.text(prefix), operand(ops.prefix, operandExpr, "right", ctx))

const range = (node: Ast.ExprRange, ctx: Context): Doc.Doc =>
  Doc.concat(
    node.start === undefined ? Doc.empty : operand(ops.range, node.start, "left", ctx),
    Doc.text(node.inclusive === true && node.end !== undefined ? "..=" : ".."),
    node.end === undefined ? Doc.empty : operand(ops.range, node.end, "right", ctx)
  )

const exprCases = (ctx: Context) =>
  Match.type<Ast.Expr>().pipe(
    Match.tagsExhaustive({
      ExprArray: (node) => list("[", "]", Array.map(node.elems, expr)),
      ExprAssign: (node) =>
        Doc.group(
          Doc.concat(
            operand(ops.assign, node.left, "left", ctx),
            Doc.text(" ="),
            Doc.indent(Doc.concat(Doc.line, operand(ops.assign, node.right, "right", ctx)))
          )
        ),
      ExprAsync: (node) => Doc.concat(Doc.text(node.capture === true ? "async move " : "async "), block(node.block)),
      ExprAwait: (node) => Doc.concat(operand(ops.postfix, node.base, "left", ctx), Doc.text(".await")),
      ExprBinary: (node) => binary(node, ctx),
      ExprBlock: (node) => labelled(node, block(node.block)),
      ExprBreak: (node) =>
        keywordWith(
          "break",
          node,
          node.expr === undefined
            ? Doc.empty
            : Doc.concat(Doc.text(" "), exprIn(node.expr, { ...ctx, stmtStart: false }))
        ),
      ExprCall: (node) =>
        Doc.concat(
          // `a.f()` is a method call; calling a field needs `(a.f)()`.
          operand(ops.postfix, node.func, "left", ctx, Predicate.isTagged(node.func, "ExprField")),
          callArgs(node.args)
        ),
      ExprCast: (node) => Doc.concat(operand(ops.cast, node.expr, "left", ctx), Doc.text(" as "), typeNoPlus(node.ty)),
      ExprClosure: (node) => closure(node, ctx),
      ExprConst: (node) => Doc.concat(Doc.text("const "), block(node.block)),
      ExprContinue: (node) => keywordWith("continue", node, Doc.empty),
      ExprField: (node) =>
        Doc.concat(
          // `1.0` would read as a float: an integer base needs `(1).0`.
          operand(
            ops.postfix,
            node.base,
            "left",
            ctx,
            Predicate.isTagged(node.base, "ExprLit") && Predicate.isTagged(node.base.lit, "LitInt")
          ),
          Doc.text("."),
          member(node.member)
        ),
      ExprForLoop: (node) =>
        labelled(
          node,
          Doc.concat(
            Doc.text("for "),
            pat(node.pat),
            Doc.text(" in "),
            exprIn(node.expr, condition),
            Doc.text(" "),
            block(node.body)
          )
        ),
      ExprIf: ifExpr,
      ExprIndex: (node) =>
        Doc.concat(operand(ops.postfix, node.expr, "left", ctx), Doc.text("["), expr(node.index), Doc.text("]")),
      ExprInfer: () => Doc.text("_"),
      ExprLet: (node) =>
        Doc.concat(Doc.text("let "), pat(node.pat), Doc.text(" = "), operand(ops.let, node.expr, "right", ctx)),
      ExprLit: (node) => literal(node.lit),
      ExprLoop: (node) => labelled(node, Doc.concat(Doc.text("loop "), block(node.body))),
      ExprMacro: (node) => macro(node.mac),
      ExprMatch: (node) =>
        Doc.concat(Doc.text("match "), exprIn(node.expr, condition), Doc.text(" "), blockOf(Array.map(node.arms, arm))),
      ExprMethodCall: (node) =>
        Doc.concat(
          operand(ops.postfix, node.receiver, "left", ctx),
          Doc.text("."),
          ident(node.method),
          node.turbofish === undefined ? Doc.empty : Doc.concat(Doc.text("::"), angleArguments(node.turbofish)),
          callArgs(node.args)
        ),
      ExprPath: (node) => qualifiedPath(node, "expr"),
      ExprRange: (node) => range(node, ctx),
      ExprRawAddr: (node) => prefixed(node.mutable ? "&raw mut " : "&raw const ", node.expr, ctx),
      ExprReference: (node) => prefixed(node.mutable ? "&mut " : "&", node.expr, ctx),
      ExprRepeat: (node) => Doc.concat(Doc.text("["), expr(node.expr), Doc.text("; "), expr(node.len), Doc.text("]")),
      ExprReturn: (node) =>
        node.expr === undefined
          ? Doc.text("return")
          : Doc.concat(Doc.text("return "), exprIn(node.expr, { ...ctx, stmtStart: false })),
      ExprStruct: (node) => (ctx.noStruct ? parens(structLit(node)) : structLit(node)),
      ExprTry: (node) => Doc.concat(operand(ops.postfix, node.expr, "left", ctx), Doc.text("?")),
      ExprTuple: (node) => tupleOf(Array.map(node.elems, expr)),
      ExprUnary: (node) => prefixed(node.op, node.expr, ctx),
      ExprUnsafe: (node) => Doc.concat(Doc.text("unsafe "), block(node.block)),
      ExprWhile: (node) =>
        labelled(node, Doc.concat(Doc.text("while "), exprIn(node.cond, condition), Doc.text(" "), block(node.body)))
    })
  )

const plainCases = exprCases(plain)
const conditionCases = exprCases(condition)
const statementCases = exprCases(statement)

// The statement context only applies to the leftmost path down from the
// statement's own expression, which may itself be block-like.
const exprIn = (node: Ast.Expr, ctx: Context): Doc.Doc => {
  if (ctx.stmtStart && isBlockLike(node)) return parens(plainCases(node))
  if (ctx.noStruct) return conditionCases(node)
  return ctx.stmtStart ? statementCases(node) : plainCases(node)
}

/**
 * Prints an expression, adding the parentheses that precedence and Rust's
 * grammar need: `(a + b) * c`, `(x as usize) < y`, `(a.f)()`, and struct
 * literals in `if`/`match` heads.
 *
 * @since 0.0.0
 * @category expressions
 */
export const expr = (node: Ast.Expr): Doc.Doc => plainCases(node)

// An expression statement's own expression may be block-like; anything
// down its left edge may not.
const statementExpr = (node: Ast.Expr): Doc.Doc => (isBlockLike(node) ? plainCases(node) : statementCases(node))

// A const generic argument or default must be a literal or a lone name;
// anything else is written as a block.
const constArg = (value: Ast.Expr): Doc.Doc =>
  Predicate.isTagged(value, "ExprLit") ||
  (Predicate.isTagged(value, "ExprPath") &&
    value.qself === undefined &&
    !value.path.leadingColon &&
    value.path.segments.length === 1 &&
    value.path.segments[0].arguments === undefined)
    ? expr(value)
    : Doc.concat(Doc.text("{ "), expr(value), Doc.text(" }"))

// ---------------------------------------------------------------------------
// Macros
// ---------------------------------------------------------------------------

const delimiters = { paren: ["(", ")"], bracket: ["[", "]"], brace: [" {", "}"] } as const

/**
 * Prints a macro invocation, passing its tokens through as written.
 *
 * @since 0.0.0
 * @category macros
 */
export const macro = (node: Ast.Macro): Doc.Doc => Doc.concat(path(node.path, "expr"), Doc.text("!"), macroBody(node))

const macroBody = (node: Ast.Macro): Doc.Doc => {
  const [open, close] = delimiters[node.delimiter]
  const inner = node.delimiter === "brace" && node.tokens !== "" ? ` ${node.tokens} ` : node.tokens
  return Doc.concat(Doc.text(open), Doc.text(inner), Doc.text(close))
}

// ---------------------------------------------------------------------------
// Statements and blocks
// ---------------------------------------------------------------------------

const blockOf = (items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(items)
    ? Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(items, Doc.hardline))),
        Doc.hardline,
        Doc.text("}")
      )
    : Doc.text("{}")

const letInit = (init: Ast.LocalInit): Doc.Doc => {
  if (init.diverge === undefined) return Doc.concat(Doc.text(" = "), expr(init.expr))
  // `let … else` can't follow `}` or a lazy boolean operator.
  const needsParens =
    endsWithBrace(init.expr) ||
    (Predicate.isTagged(init.expr, "ExprBinary") && (init.expr.op === "&&" || init.expr.op === "||"))
  return Doc.concat(
    Doc.text(" = "),
    needsParens ? parens(expr(init.expr)) : expr(init.expr),
    Doc.text(" else "),
    block(init.diverge)
  )
}

const stmt = (node: Ast.Stmt, last: boolean): Doc.Doc =>
  Match.valueTags(node, {
    Local: (local) =>
      withTrivia(
        Doc.concat(
          Doc.text("let "),
          pat(local.pat),
          local.ty === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(local.ty)),
          local.init === undefined ? Doc.empty : letInit(local.init),
          Doc.text(";")
        ),
        local
      ),
    StmtExpr: (stmtExpr) =>
      withTrivia(
        Doc.concat(
          statementExpr(stmtExpr.expr),
          // Only a block-like expression can end a statement without `;`
          // anywhere but last.
          stmtExpr.semi || (!last && !isBlockLike(stmtExpr.expr)) ? Doc.text(";") : Doc.empty
        ),
        stmtExpr
      ),
    StmtMacro: (stmtMacro) =>
      withTrivia(
        Doc.concat(macro(stmtMacro.mac), stmtMacro.mac.delimiter === "brace" ? Doc.empty : Doc.text(";")),
        stmtMacro
      ),
    StmtItem: (stmtItem) => item(stmtItem.item)
  })

/**
 * Prints a block, one statement per line.
 *
 * @since 0.0.0
 * @category statements
 */
export const block = (node: Ast.Block): Doc.Doc =>
  blockOf(Array.map(node.stmts, (state, index) => stmt(state, index === node.stmts.length - 1)))

// ---------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------

const rangeBound = (node: Ast.RangeBound): Doc.Doc =>
  Match.valueTags(node, {
    NegativeLit: (neg) => Doc.concat(Doc.text("-"), literal(neg.lit)),
    Path: (part) => path(part, "expr"),
    LitStr: literal,
    LitByteStr: literal,
    LitCStr: literal,
    LitByte: literal,
    LitChar: literal,
    LitInt: literal,
    LitFloat: literal,
    LitBool: literal
  })

// Or-patterns and ranges are ambiguous after `&` and `@`: `&(0..=9)`.
const patOperand = (node: Ast.Pat): Doc.Doc =>
  Predicate.isTagged(node, "PatOr") || Predicate.isTagged(node, "PatRange") ? parens(pat(node)) : pat(node)

const isShorthandPat = (field: Ast.FieldPat): boolean =>
  !Predicate.isNumber(field.member) &&
  Predicate.isTagged(field.pat, "PatIdent") &&
  field.pat.subpat === undefined &&
  field.pat.ident.name === field.member.name

/**
 * Prints a pattern, adding the parentheses the grammar needs, such as
 * `&(A | B)`.
 *
 * @since 0.0.0
 * @category patterns
 */
export const pat: (node: Ast.Pat) => Doc.Doc = Match.type<Ast.Pat>().pipe(
  Match.tagsExhaustive({
    PatIdent: (node) =>
      Doc.concat(
        node.byRef === true ? Doc.text("ref ") : Doc.empty,
        node.mutable === true ? Doc.text("mut ") : Doc.empty,
        ident(node.ident),
        node.subpat === undefined ? Doc.empty : Doc.concat(Doc.text(" @ "), patOperand(node.subpat))
      ),
    PatLit: (node) => rangeBound(node.lit),
    PatMacro: (node) => macro(node.mac),
    PatOr: (node) => Doc.group(Doc.join(Array.map(node.cases, pat), Doc.concat(Doc.line, Doc.text("| ")))),
    PatPath: (node) => qualifiedPath(node, "expr"),
    PatRange: (node) =>
      Doc.concat(
        node.start === undefined ? Doc.empty : rangeBound(node.start),
        Doc.text(node.inclusive === true && node.end !== undefined ? "..=" : ".."),
        node.end === undefined ? Doc.empty : rangeBound(node.end)
      ),
    PatReference: (node) => Doc.concat(Doc.text(node.mutable ? "&mut " : "&"), patOperand(node.pat)),
    PatRest: () => Doc.text(".."),
    PatSlice: (node) => list("[", "]", Array.map(node.elems, pat)),
    PatStruct: (node) =>
      braced(qualifiedPath(node, "expr"), [
        ...Array.map(node.fields, (field) =>
          isShorthandPat(field) ? pat(field.pat) : Doc.concat(member(field.member), Doc.text(": "), pat(field.pat))
        ),
        ...(node.rest === true ? [Doc.text("..")] : [])
      ]),
    PatTuple: (node) =>
      node.elems.length === 1 && Predicate.isTagged(node.elems[0], "PatRest")
        ? Doc.text("(..)")
        : tupleOf(Array.map(node.elems, pat)),
    PatTupleStruct: (node) => Doc.concat(qualifiedPath(node, "expr"), list("(", ")", Array.map(node.elems, pat))),
    PatWild: () => Doc.text("_")
  })
)

// ---------------------------------------------------------------------------
// Generic arguments
// ---------------------------------------------------------------------------

const angleArguments = (node: Ast.AngleBracketedGenericArguments): Doc.Doc =>
  list("<", ">", Array.map(node.args, genericArgument))

const pathArguments = (node: Ast.PathArguments, style: PathStyle): Doc.Doc =>
  Match.valueTags(node, {
    AngleBracketedGenericArguments: (args) =>
      Doc.concat(style === "expr" ? Doc.text("::") : Doc.empty, angleArguments(args)),
    ParenthesizedGenericArguments: (args) => Doc.concat(list("(", ")", Array.map(args.inputs, type)), returnType(args))
  })

const genericArgument = (node: Ast.GenericArgument): Doc.Doc =>
  Match.valueTags(node, {
    Lifetime: lifetime,
    GenericConst: (arg) => constArg(arg.expr),
    AssocType: (arg) =>
      Doc.concat(
        ident(arg.ident),
        arg.generics === undefined ? Doc.empty : angleArguments(arg.generics),
        Doc.text(" = "),
        type(arg.ty)
      ),
    AssocConst: (arg) => Doc.concat(ident(arg.ident), Doc.text(" = "), constArg(arg.value)),
    Constraint: (arg) => Doc.concat(ident(arg.ident), Doc.text(": "), bounds(arg.bounds)),
    TypeArray: type,
    TypeBareFn: type,
    TypeImplTrait: type,
    TypeInfer: type,
    TypeNever: type,
    TypePath: type,
    TypePtr: type,
    TypeReference: type,
    TypeSlice: type,
    TypeTraitObject: type,
    TypeTuple: type
  })

// ---------------------------------------------------------------------------
// Bounds and generics
// ---------------------------------------------------------------------------

const boundLifetimes = (node: { readonly lifetimes?: Ast.BoundLifetimes }): Doc.Doc =>
  node.lifetimes === undefined
    ? Doc.empty
    : Doc.concat(Doc.text("for"), list("<", ">", Array.map(node.lifetimes.lifetimes, lifetimeParam)), Doc.text(" "))

const typeParamBound: (node: Ast.TypeParamBound) => Doc.Doc = Match.type<Ast.TypeParamBound>().pipe(
  Match.tagsExhaustive({
    TraitBound: (node) =>
      Doc.concat(node.maybe === true ? Doc.text("?") : Doc.empty, boundLifetimes(node), path(node.path)),
    Lifetime: lifetime,
    PreciseCapture: (node) =>
      Doc.concat(
        Doc.text("use"),
        list(
          "<",
          ">",
          Array.map(node.params, (param) => (Predicate.isTagged(param, "Lifetime") ? lifetime(param) : ident(param)))
        )
      )
  })
)

/**
 * Prints bounds joined with `+`: `Clone + Send + 'static`.
 *
 * @since 0.0.0
 * @category generics
 */
export const bounds = (nodes: ReadonlyArray<Ast.TypeParamBound>): Doc.Doc =>
  plusSeparated(Array.map(nodes, typeParamBound))

const lifetimeParam = (node: Ast.LifetimeParam): Doc.Doc =>
  Doc.concat(
    lifetime(node.lifetime),
    Array.isReadonlyArrayNonEmpty(node.bounds)
      ? Doc.concat(Doc.text(": "), plusSeparated(Array.map(node.bounds, lifetime)))
      : Doc.empty
  )

const genericParam: (node: Ast.GenericParam) => Doc.Doc = Match.type<Ast.GenericParam>().pipe(
  Match.tagsExhaustive({
    LifetimeParam: lifetimeParam,
    TypeParam: (node) =>
      Doc.concat(
        ident(node.ident),
        Array.isReadonlyArrayNonEmpty(node.bounds) ? Doc.concat(Doc.text(": "), bounds(node.bounds)) : Doc.empty,
        node.default === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), type(node.default))
      ),
    ConstParam: (node) =>
      Doc.concat(
        Doc.text("const "),
        ident(node.ident),
        Doc.text(": "),
        type(node.ty),
        node.default === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), constArg(node.default))
      )
  })
)

/**
 * Prints a declaration's generic parameters, `<'a, T: Clone, const N: usize>`,
 * or nothing when it has none. The `where` clause prints separately, with
 * {@link whereClause}, since it goes after the rest of the signature.
 *
 * @since 0.0.0
 * @category generics
 */
export const genericParams = (node: Ast.Generics): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(node.params) ? list("<", ">", Array.map(node.params, genericParam)) : Doc.empty

const wherePredicate: (node: Ast.WherePredicate) => Doc.Doc = Match.type<Ast.WherePredicate>().pipe(
  Match.tagsExhaustive({
    PredicateLifetime: (node) =>
      Doc.concat(lifetime(node.lifetime), Doc.text(": "), plusSeparated(Array.map(node.bounds, lifetime))),
    PredicateType: (node) =>
      Doc.concat(boundLifetimes(node), typeNoPlus(node.boundedTy), Doc.text(": "), bounds(node.bounds))
  })
)

/**
 * Prints a `where` clause, starting with a line break, or nothing when there
 * are no predicates. Short clauses stay on the signature's line
 * (` where T: Clone`); long ones put each predicate on its own line.
 *
 * @since 0.0.0
 * @category generics
 */
export const whereClause = (node: Ast.Generics): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(node.whereClause)
    ? Doc.group(
        Doc.concat(
          Doc.line,
          Doc.text("where"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.join(Array.map(node.whereClause, wherePredicate), Doc.concat(Doc.text(","), Doc.line)),
              Doc.ifBreak(Doc.text(","))
            )
          )
        )
      )
    : Doc.empty

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const returnType = (node: { readonly output?: Ast.Type }): Doc.Doc =>
  node.output === undefined ? Doc.empty : Doc.concat(Doc.text(" -> "), typeNoPlus(node.output))

const bareFnArg = (node: Ast.BareFnArg): Doc.Doc =>
  Doc.concat(node.name === undefined ? Doc.empty : Doc.concat(identOrKeyword(node.name), Doc.text(": ")), type(node.ty))

/**
 * Prints a type.
 *
 * @since 0.0.0
 * @category types
 */
export const type: (node: Ast.Type) => Doc.Doc = Match.type<Ast.Type>().pipe(
  Match.tagsExhaustive({
    TypeArray: (node) => Doc.concat(Doc.text("["), type(node.elem), Doc.text("; "), expr(node.len), Doc.text("]")),
    TypeBareFn: (node) =>
      Doc.concat(
        boundLifetimes(node),
        node.unsafety === true ? Doc.text("unsafe ") : Doc.empty,
        node.abi === undefined ? Doc.empty : Doc.concat(Doc.text("extern "), literal(node.abi), Doc.text(" ")),
        Doc.text("fn"),
        list("(", ")", [...Array.map(node.inputs, bareFnArg), ...(node.variadic === true ? [Doc.text("...")] : [])]),
        returnType(node)
      ),
    TypeImplTrait: (node) => Doc.concat(Doc.text("impl "), bounds(node.bounds)),
    TypeInfer: () => Doc.text("_"),
    TypeNever: () => Doc.text("!"),
    TypePath: (node) => qualifiedPath(node, "type"),
    TypePtr: (node) => Doc.concat(Doc.text(node.mutable ? "*mut " : "*const "), typeNoPlus(node.elem)),
    TypeReference: (node) =>
      Doc.concat(
        Doc.text("&"),
        node.lifetime === undefined ? Doc.empty : Doc.concat(lifetime(node.lifetime), Doc.text(" ")),
        node.mutable ? Doc.text("mut ") : Doc.empty,
        typeNoPlus(node.elem)
      ),
    TypeSlice: (node) => Doc.concat(Doc.text("["), type(node.elem), Doc.text("]")),
    TypeTraitObject: (node) => Doc.concat(Doc.text("dyn "), bounds(node.bounds)),
    TypeTuple: (node) =>
      node.elems.length === 1
        ? Doc.concat(Doc.text("("), type(node.elems[0]), Doc.text(",)"))
        : list("(", ")", Array.map(node.elems, type))
  })
)

// After `&`, `*const`, `->` and before a bound's `:`, a `+` would bind to the
// outer syntax, so `impl`/`dyn` types with several bounds need parentheses:
// `&(dyn Read + Send)`.
const typeNoPlus = (node: Ast.Type): Doc.Doc =>
  (Predicate.isTagged(node, "TypeImplTrait") || Predicate.isTagged(node, "TypeTraitObject")) && node.bounds.length > 1
    ? Doc.concat(Doc.text("("), type(node), Doc.text(")"))
    : type(node)

// ---------------------------------------------------------------------------
// Attributes and visibility
// ---------------------------------------------------------------------------

const meta: (node: Ast.Meta) => Doc.Doc = Match.type<Ast.Meta>().pipe(
  Match.tagsExhaustive({
    MetaPath: (node) => path(node.path, "expr"),
    MetaList: (node) => Doc.concat(path(node.path, "expr"), Doc.text("("), Doc.text(node.tokens), Doc.text(")")),
    MetaNameValue: (node) => Doc.concat(path(node.path, "expr"), Doc.text(" = "), expr(node.value))
  })
)

/**
 * Prints an attribute: `#[derive(Debug)]` or `#![allow(dead_code)]`.
 *
 * @since 0.0.0
 * @category attributes
 */
export const attribute = (node: Ast.Attribute): Doc.Doc =>
  Doc.concat(
    Doc.text(node.inner === true ? "#![" : "#["),
    node.unsafety === true ? Doc.concat(Doc.text("unsafe("), meta(node.meta), Doc.text(")")) : meta(node.meta),
    Doc.text("]")
  )

// Outer attributes, each on its own line above what they apply to.
const outerAttrs = (node: { readonly attrs?: ReadonlyArray<Ast.Attribute> }): Doc.Doc =>
  Doc.concat(...Array.map(node.attrs ?? [], (attr) => Doc.concat(attribute(attr), Doc.hardline)))

// Attributes on a parameter or tuple field stay on its line.
const inlineAttrs = (node: { readonly attrs?: ReadonlyArray<Ast.Attribute> }): Doc.Doc =>
  Doc.concat(...Array.map(node.attrs ?? [], (attr) => Doc.concat(attribute(attr), Doc.text(" "))))

/**
 * Prints a visibility followed by a space, or nothing for private.
 *
 * @since 0.0.0
 * @category visibility
 */
export const visibility = (node: { readonly vis?: Ast.Visibility }): Doc.Doc =>
  node.vis === undefined
    ? Doc.empty
    : Doc.concat(
        Predicate.isString(node.vis)
          ? Doc.text(node.vis)
          : Doc.concat(Doc.text("pub(in "), path(node.vis.path), Doc.text(")")),
        Doc.text(" ")
      )

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

// The `where` clause, then what follows it (`{`, `;`, `= …`). A short clause
// stays on the line; a long one, or one before a multi-line body, puts each
// predicate on its own line and what follows on the next.
const whereThen = (node: { readonly generics?: Ast.Generics }, next: Doc.Doc, spaced: boolean): Doc.Doc => {
  const predicates = node.generics?.whereClause ?? []
  return Array.isReadonlyArrayNonEmpty(predicates)
    ? Doc.group(
        Doc.concat(
          Doc.line,
          Doc.text("where"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.join(Array.map(predicates, wherePredicate), Doc.concat(Doc.text(","), Doc.line)),
              Doc.ifBreak(Doc.text(","))
            )
          ),
          spaced ? Doc.line : Doc.softline,
          next
        )
      )
    : Doc.concat(spaced ? Doc.text(" ") : Doc.empty, next)
}

const params = (node: { readonly generics?: Ast.Generics }): Doc.Doc =>
  node.generics === undefined ? Doc.empty : genericParams(node.generics)

const fnArg: (node: Ast.FnArg) => Doc.Doc = Match.type<Ast.FnArg>().pipe(
  Match.tagsExhaustive({
    Receiver: (node) =>
      Doc.concat(
        node.mutable === true ? Doc.text("mut self") : Doc.text("self"),
        node.ty === undefined ? Doc.empty : Doc.concat(Doc.text(": "), type(node.ty))
      ),
    RefReceiver: (node) =>
      Doc.concat(
        Doc.text("&"),
        node.lifetime === undefined ? Doc.empty : Doc.concat(lifetime(node.lifetime), Doc.text(" ")),
        node.mutable === true ? Doc.text("mut ") : Doc.empty,
        Doc.text("self")
      ),
    PatType: (node) =>
      Doc.concat(
        inlineAttrs(node),
        // Function parameters can't be bare or-patterns.
        Predicate.isTagged(node.pat, "PatOr") ? parens(pat(node.pat)) : pat(node.pat),
        Doc.text(": "),
        type(node.ty)
      )
  })
)

const signature = (node: Ast.Signature): Doc.Doc =>
  Doc.concat(
    node.constness === true ? Doc.text("const ") : Doc.empty,
    node.asyncness === true ? Doc.text("async ") : Doc.empty,
    node.unsafety === true ? Doc.text("unsafe ") : Doc.empty,
    node.abi === undefined ? Doc.empty : Doc.concat(Doc.text("extern "), literal(node.abi), Doc.text(" ")),
    Doc.text("fn "),
    ident(node.ident),
    params(node),
    list("(", ")", Array.map(node.inputs, fnArg)),
    returnType(node)
  )

// `{ items }`, with a blank line between items unless both are one-liners of
// the same kind, such as consecutive `use` declarations.
const itemsBlock = (docs: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(docs)
    ? Doc.concat(Doc.text("{"), Doc.indent(Doc.concat(Doc.hardline, ...docs)), Doc.hardline, Doc.text("}"))
    : Doc.text("{}")

const groupable = HashSet.make(
  "ItemUse",
  "ItemConst",
  "ItemStatic",
  "ItemType",
  "ImplItemConst",
  "ImplItemType",
  "TraitItemConst",
  "TraitItemType"
)

const separated = <A extends { readonly _tag: string }>(
  nodes: ReadonlyArray<A>,
  print: (node: A) => Doc.Doc
): ReadonlyArray<Doc.Doc> =>
  Array.map(nodes, (node, index) => {
    const previous = index === 0 ? undefined : nodes[index - 1]
    const tight = previous !== undefined && previous._tag === node._tag && HashSet.has(groupable, node._tag)
    return index === 0
      ? print(node)
      : Doc.concat(tight ? Doc.hardline : Doc.concat(Doc.hardline, Doc.hardline), print(node))
  })

const fieldNamed = (node: Ast.Field): Doc.Doc =>
  withTrivia(
    Doc.concat(outerAttrs(node), visibility(node), ident(node.ident), Doc.text(": "), type(node.ty), Doc.text(",")),
    node
  )

const tupleField = (node: Ast.TupleField): Doc.Doc => Doc.concat(inlineAttrs(node), visibility(node), type(node.ty))

const namedFields = (fields: ReadonlyArray<Ast.Field>): Doc.Doc =>
  Array.isReadonlyArrayNonEmpty(fields)
    ? Doc.concat(
        Doc.text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(Array.map(fields, fieldNamed), Doc.hardline))),
        Doc.hardline,
        Doc.text("}")
      )
    : Doc.text("{}")

// A struct's body: the `where` clause goes before named fields but after
// tuple fields.
const structBody = (node: { readonly generics?: Ast.Generics; readonly fields: Ast.Fields }): Doc.Doc =>
  Match.valueTags(node.fields, {
    FieldsNamed: (fields) => whereThen(node, namedFields(fields.named), true),
    FieldsUnnamed: (fields) =>
      Doc.concat(list("(", ")", Array.map(fields.unnamed, tupleField)), whereThen(node, Doc.text(";"), false)),
    FieldsUnit: () => whereThen(node, Doc.text(";"), false)
  })

const variant = (node: Ast.Variant): Doc.Doc =>
  withTrivia(
    Doc.concat(
      outerAttrs(node),
      ident(node.ident),
      Match.valueTags(node.fields, {
        FieldsNamed: (fields) =>
          braced(
            Doc.empty,
            Array.map(fields.named, (field) =>
              Doc.concat(inlineAttrs(field), visibility(field), ident(field.ident), Doc.text(": "), type(field.ty))
            )
          ),
        FieldsUnnamed: (fields) => list("(", ")", Array.map(fields.unnamed, tupleField)),
        FieldsUnit: () => Doc.empty
      }),
      node.discriminant === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expr(node.discriminant)),
      Doc.text(",")
    ),
    node
  )

const itemMacro = (node: Ast.ItemMacro): Doc.Doc =>
  withTrivia(
    Doc.concat(
      outerAttrs(node),
      node.ident === undefined
        ? macro(node.mac)
        : Doc.concat(path(node.mac.path, "expr"), Doc.text("! "), ident(node.ident), macroBody(node.mac)),
      node.mac.delimiter === "brace" ? Doc.empty : Doc.text(";")
    ),
    node
  )

const implItem: (node: Ast.ImplItem) => Doc.Doc = Match.type<Ast.ImplItem>().pipe(
  Match.tagsExhaustive({
    ImplItemConst: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("const "),
          ident(node.ident),
          Doc.text(": "),
          type(node.ty),
          Doc.text(" = "),
          expr(node.expr),
          Doc.text(";")
        ),
        node
      ),
    ImplItemFn: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          signature(node.sig),
          whereThen(node.sig, block(node.block), true)
        ),
        node
      ),
    ImplItemType: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("type "),
          ident(node.ident),
          params(node),
          Doc.text(" = "),
          type(node.ty),
          whereThen(node, Doc.text(";"), false)
        ),
        node
      ),
    ItemMacro: itemMacro
  })
)

const traitItem: (node: Ast.TraitItem) => Doc.Doc = Match.type<Ast.TraitItem>().pipe(
  Match.tagsExhaustive({
    TraitItemConst: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          Doc.text("const "),
          ident(node.ident),
          Doc.text(": "),
          type(node.ty),
          node.default === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), expr(node.default)),
          Doc.text(";")
        ),
        node
      ),
    TraitItemFn: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          signature(node.sig),
          whereThen(
            node.sig,
            node.default === undefined ? Doc.text(";") : block(node.default),
            node.default !== undefined
          )
        ),
        node
      ),
    TraitItemType: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          Doc.text("type "),
          ident(node.ident),
          params(node),
          Array.isReadonlyArrayNonEmpty(node.bounds) ? Doc.concat(Doc.text(": "), bounds(node.bounds)) : Doc.empty,
          whereThen(
            node,
            Doc.concat(
              node.default === undefined ? Doc.empty : Doc.concat(Doc.text(" = "), type(node.default)),
              Doc.text(";")
            ),
            false
          )
        ),
        node
      ),
    ItemMacro: itemMacro
  })
)

const useIdent = (node: Identifier.Identifier | Ast.PathKeyword): Doc.Doc => identOrKeyword(node)

const useTree: (node: Ast.UseTree) => Doc.Doc = Match.type<Ast.UseTree>().pipe(
  Match.tagsExhaustive({
    UsePath: (node) => Doc.concat(useIdent(node.ident), Doc.text("::"), useTree(node.tree)),
    UseName: (node) => useIdent(node.ident),
    UseRename: (node) => Doc.concat(useIdent(node.ident), Doc.text(" as "), identOrKeyword(node.rename)),
    UseGlob: () => Doc.text("*"),
    UseGroup: (node) => list("{", "}", Array.map(node.items, useTree))
  })
)

/**
 * Prints an item with its documentation, attributes and visibility.
 * Generic items with a long `where` clause put each predicate on its own
 * line and the body's `{` on the next.
 *
 * @since 0.0.0
 * @category items
 */
export const item: (node: Ast.Item) => Doc.Doc = Match.type<Ast.Item>().pipe(
  Match.tagsExhaustive({
    ItemConst: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("const "),
          identOrKeyword(node.ident),
          Doc.text(": "),
          type(node.ty),
          Doc.text(" = "),
          expr(node.expr),
          Doc.text(";")
        ),
        node
      ),
    ItemEnum: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("enum "),
          ident(node.ident),
          params(node),
          whereThen(
            node,
            Array.isReadonlyArrayNonEmpty(node.variants)
              ? Doc.concat(
                  Doc.text("{"),
                  Doc.indent(Doc.concat(Doc.hardline, Doc.join(Array.map(node.variants, variant), Doc.hardline))),
                  Doc.hardline,
                  Doc.text("}")
                )
              : Doc.text("{}"),
            true
          )
        ),
        node
      ),
    ItemFn: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          signature(node.sig),
          whereThen(node.sig, block(node.block), true)
        ),
        node
      ),
    ItemImpl: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          node.unsafety === true ? Doc.text("unsafe ") : Doc.empty,
          Doc.text("impl"),
          params(node),
          Doc.text(" "),
          node.trait === undefined
            ? Doc.empty
            : Doc.concat(
                node.trait.negative === true ? Doc.text("!") : Doc.empty,
                path(node.trait.path),
                Doc.text(" for ")
              ),
          typeNoPlus(node.selfTy),
          whereThen(node, itemsBlock(separated(node.items, implItem)), true)
        ),
        node
      ),
    ItemMacro: itemMacro,
    ItemMod: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("mod "),
          ident(node.ident),
          node.content === undefined
            ? Doc.text(";")
            : Doc.concat(Doc.text(" "), itemsBlock(separated(node.content, item)))
        ),
        node
      ),
    ItemStatic: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text(node.mutable === true ? "static mut " : "static "),
          ident(node.ident),
          Doc.text(": "),
          type(node.ty),
          Doc.text(" = "),
          expr(node.expr),
          Doc.text(";")
        ),
        node
      ),
    ItemStruct: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("struct "),
          ident(node.ident),
          params(node),
          structBody(node)
        ),
        node
      ),
    ItemTrait: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          node.unsafety === true ? Doc.text("unsafe ") : Doc.empty,
          Doc.text("trait "),
          ident(node.ident),
          params(node),
          Array.isReadonlyArrayNonEmpty(node.supertraits)
            ? Doc.concat(Doc.text(": "), bounds(node.supertraits))
            : Doc.empty,
          whereThen(node, itemsBlock(separated(node.items, traitItem)), true)
        ),
        node
      ),
    ItemType: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text("type "),
          ident(node.ident),
          params(node),
          whereThen(node, Doc.concat(Doc.text("= "), type(node.ty), Doc.text(";")), true)
        ),
        node
      ),
    ItemUse: (node) =>
      withTrivia(
        Doc.concat(
          outerAttrs(node),
          visibility(node),
          Doc.text(node.leadingColon === true ? "use ::" : "use "),
          useTree(node.tree),
          Doc.text(";")
        ),
        node
      )
  })
)

/**
 * Prints a whole source file: `//!` documentation, inner attributes, then
 * the items with blank lines between them. Print the result with
 * `SourceFile.make` and `SourceFile.print` (or `Emitter.emit`) from the core
 * package to get the final newline.
 *
 * @since 0.0.0
 * @category files
 */
export const file = (node: Ast.File): Doc.Doc => {
  const docs = node.docs === undefined ? [] : [commentLines("//!", new Trivia.DocComment({ text: node.docs }))]
  const attrs = Array.isReadonlyArrayNonEmpty(node.attrs ?? [])
    ? [Doc.join(Array.map(node.attrs ?? [], attribute), Doc.hardline)]
    : []
  const items = Array.isReadonlyArrayNonEmpty(node.items) ? [Doc.concat(...separated(node.items, item))] : []
  return Doc.join([...docs, ...attrs, ...items], Doc.concat(Doc.hardline, Doc.hardline))
}
