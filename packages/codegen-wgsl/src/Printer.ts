/**
 * Turns WGSL syntax into documents. Printing is total: every node that can be
 * built prints as valid WGSL syntax, with the parentheses the grammar needs.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Arr from "effect/Array"
import * as Eq from "effect/Equal"
import * as Match from "effect/Match"
import * as P from "effect/Predicate"
import type * as Ast from "./Ast.ts"
import type * as Declaration from "./Declaration.ts"
import * as Grammar from "./internal/grammar.ts"

const text = Doc.text
const commaLine = Doc.concat(text(","), Doc.line)

// A comma-separated list that breaks one item per line, with a trailing comma
// when broken (WGSL allows one everywhere a list does).
const list = (items: ReadonlyArray<Doc.Doc>, open: string, close: string): Doc.Doc =>
  Doc.enclose(Doc.concat(Doc.join(items, commaLine), Doc.ifBreak(text(","))), text(open), text(close))

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const templated = (name: string, args: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Doc.concat(text(name), text("<"), Doc.join(args, text(", ")), text(">"))

/**
 * Prints a type.
 *
 * @since 0.0.0
 * @category printing
 */
export const type = (node: Ast.Type): Doc.Doc =>
  Match.valueTags(node, {
    Scalar: (t) => text(t.kind),
    Vector: (t) => templated(`vec${t.size}`, [text(t.component)]),
    Matrix: (t) => templated(`mat${t.columns}x${t.rows}`, [text(t.component)]),
    Atomic: (t) => templated("atomic", [text(t.component)]),
    ArrayType: (t) =>
      templated("array", t.count === undefined ? [type(t.element)] : [type(t.element), templateExpression(t.count)]),
    Pointer: (t) =>
      templated("ptr", [text(t.addressSpace), type(t.store), ...(t.access === undefined ? [] : [text(t.access)])]),
    Sampler: (t) => text(t.comparison ? "sampler_comparison" : "sampler"),
    SampledTexture: (t) => templated(`texture_${t.dimension}`, [text(t.sampled)]),
    MultisampledTexture: (t) => templated("texture_multisampled_2d", [text(t.sampled)]),
    DepthTexture: (t) => text(`texture_depth_${t.dimension}`),
    StorageTexture: (t) => templated(`texture_storage_${t.dimension}`, [text(t.format), text(t.access)]),
    ExternalTexture: () => text("texture_external"),
    TypeName: (t) => text(t.name.text)
  })

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

// `inList`: the expression is an item of a comma-separated list, where
// `a < b, c > d` would read as a template list, so ordering comparisons get
// parentheses. `&&` and `||` pass it to their operands; brackets reset it.
interface Context {
  readonly inList: boolean
}

const top: Context = { inList: false }
const listItem: Context = { inList: true }

const parens = (doc: Doc.Doc): Doc.Doc => Doc.concat(text("("), doc, text(")"))

const intText = (lit: Ast.IntLiteral): string => {
  const value = lit.value.value
  const suffix = lit.suffix ?? ""
  if (lit.suffix === "i" && value === Grammar.i32Min) {
    return `i32(${Literal.integerText(value)})`
  }
  return `${Literal.integerText(value)}${suffix}`
}

const floatText = (lit: Ast.FloatLiteral): string => {
  const value = lit.value.value
  const magnitude = Literal.floatText(Math.abs(value))
  return `${Grammar.isNegativeFloat(value) ? "-" : ""}${magnitude}${lit.suffix ?? ""}`
}

const args = (items: ReadonlyArray<Ast.Expression>): Doc.Doc =>
  list(
    Arr.map(items, (item) => expressionIn(item, listItem)),
    "(",
    ")"
  )

// Template arguments end at the first top-level `>`, so any operator
// expression inside one is parenthesised.
const templateExpression = (expr: Ast.Expression): Doc.Doc =>
  P.isTagged(expr, "Binary") ? parens(expressionIn(expr, top)) : expressionIn(expr, top)

const templateArg = (arg: Ast.TemplateArg): Doc.Doc => (isExpression(arg) ? templateExpression(arg) : type(arg))

const expressionTags: Record<Ast.Expression["_tag"], true> = {
  IntLiteral: true,
  FloatLiteral: true,
  BoolLiteral: true,
  Ident: true,
  Call: true,
  Construct: true,
  Index: true,
  Member: true,
  Unary: true,
  Binary: true
}

const isExpression = (arg: Ast.TemplateArg): arg is Ast.Expression => arg._tag in expressionTags

// Prints `child` in a position that accepts it only when `fits`, otherwise in
// parentheses (which reset the list context).
const operand = (child: Ast.Expression, fits: boolean, context: Context): Doc.Doc =>
  fits ? expressionIn(child, context) : parens(expressionIn(child, top))

// `- -x` and `& &x` would lex as `--` and `&&`.
const mergesWith = (op: Ast.UnaryOperator, child: Ast.Expression): boolean => {
  if (op !== "-" && op !== "&") return false
  if (P.isTagged(child, "Unary")) return child.op === op
  return op === "-" && Grammar.formOf(child) === "unary"
}

const binary = (node: Ast.Binary, context: Context): Doc.Doc => {
  const passes = node.op === "&&" || node.op === "||" ? context : top
  const left = operand(node.left, Grammar.fitsBinary(node.op, "left", Grammar.formOf(node.left)), passes)
  const right = operand(node.right, Grammar.fitsBinary(node.op, "right", Grammar.formOf(node.right)), passes)
  // No indent of its own: the enclosing statement or bracket indents the
  // continuation lines once, however deep the operator nesting.
  return Doc.group(Doc.concat(left, text(` ${node.op}`), Doc.line, right))
}

const expressionIn = (node: Ast.Expression, context: Context): Doc.Doc =>
  Match.valueTags(node, {
    IntLiteral: (lit) => text(intText(lit)),
    FloatLiteral: (lit) => text(floatText(lit)),
    BoolLiteral: (lit) => text(lit.value.value ? "true" : "false"),
    Ident: (id) => text(id.name.text),
    Call: (call) =>
      Doc.concat(
        text(call.callee.text),
        call.templateArgs === undefined
          ? Doc.empty
          : Doc.concat(text("<"), Doc.join(Arr.map(call.templateArgs, templateArg), text(", ")), text(">")),
        args(call.args)
      ),
    Construct: (ctor) => Doc.concat(type(ctor.type), args(ctor.args)),
    Index: (index) =>
      Doc.concat(
        operand(index.base, Grammar.fitsPostfix(Grammar.formOf(index.base)), top),
        text("["),
        expressionIn(index.index, top),
        text("]")
      ),
    Member: (member) =>
      Doc.concat(
        operand(member.base, Grammar.fitsPostfix(Grammar.formOf(member.base)), top),
        text("."),
        text(member.member.text)
      ),
    Unary: (unary) =>
      Doc.concat(
        text(unary.op),
        operand(
          unary.operand,
          Grammar.fitsUnary(Grammar.formOf(unary.operand)) && !mergesWith(unary.op, unary.operand),
          top
        )
      ),
    Binary: (bin) => (context.inList && Grammar.isOrdering(bin.op) ? parens(binary(bin, top)) : binary(bin, context))
  })

/**
 * Prints an expression, parenthesising subexpressions where WGSL's grammar
 * needs it.
 *
 * @since 0.0.0
 * @category printing
 */
export const expression = (node: Ast.Expression): Doc.Doc => expressionIn(node, top)

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

// WGSL block comments nest, so text holding a delimiter falls back to line
// comments rather than risk unbalancing them.
const commentLines = (comment: Trivia.Comment): ReadonlyArray<string> =>
  P.isTagged(comment, "BlockComment") && !comment.text.includes("/*") && !comment.text.includes("*/")
    ? [`/* ${comment.text} */`]
    : Arr.map(Trivia.lines(comment), (line) => (line === "" ? "//" : `// ${line}`))

const withTrivia = (node: { readonly trivia?: Trivia.Trivia }, doc: Doc.Doc): Doc.Doc => {
  if (node.trivia === undefined) return doc
  const leading = Arr.flatMap(node.trivia.leading, (comment) =>
    Arr.map(commentLines(comment), (line) => Doc.concat(text(line), Doc.hardline))
  )
  const trailing = Arr.map(node.trivia.trailing, (comment) =>
    Doc.lineSuffix(text(` ${commentLines(comment).join(" ")}`))
  )
  return Doc.concat(...leading, doc, ...trailing)
}

const block = (body: ReadonlyArray<Ast.Statement>, ...tail: ReadonlyArray<Doc.Doc>): Doc.Doc => {
  const items = [...Arr.map(body, statement), ...tail]
  return Arr.isArrayNonEmpty(items)
    ? Doc.concat(
        text("{"),
        Doc.indent(Doc.concat(Doc.hardline, Doc.join(items, Doc.hardline))),
        Doc.hardline,
        text("}")
      )
    : text("{}")
}

const typed = (keyword: string, name: string, node: { readonly type?: Ast.Type }): Doc.Doc =>
  Doc.concat(text(`${keyword} ${name}`), node.type === undefined ? Doc.empty : Doc.concat(text(": "), type(node.type)))

// A bracketed value (a call or constructor) stays after the operator and
// breaks inside its brackets instead.
const assigned = (head: Doc.Doc, op: Ast.AssignOperator, value: Ast.Expression): Doc.Doc =>
  P.isTagged(value, "Call") || P.isTagged(value, "Construct")
    ? Doc.concat(head, text(` ${op} `), expression(value))
    : Doc.group(Doc.concat(head, text(` ${op}`), Doc.indent(Doc.concat(Doc.line, expression(value)))))

// The statements a `for` header holds, without their semicolons or comments.
const simple = (node: Ast.ForInit): Doc.Doc =>
  Match.valueTags(node, {
    Let: (s) => assigned(typed("let", s.name.text, s), "=", s.value),
    Const: (s) => assigned(typed("const", s.name.text, s), "=", s.value),
    Var: (s) =>
      s.value === undefined ? typed("var", s.name.text, s) : assigned(typed("var", s.name.text, s), "=", s.value),
    Assign: (s) => assigned(expression(s.target), s.op, s.value),
    PhonyAssign: (s) => assigned(text("_"), "=", s.value),
    Increment: (s) => Doc.concat(expression(s.target), text("++")),
    Decrement: (s) => Doc.concat(expression(s.target), text("--")),
    CallStatement: (s) => expression(s.call)
  })

const semi = (doc: Doc.Doc): Doc.Doc => Doc.concat(doc, text(";"))

// An expression after a keyword, whose continuation lines indent once.
const hanging = (node: Ast.Expression): Doc.Doc => Doc.group(Doc.indent(expression(node)))

const ifChain = (node: Ast.If): Doc.Doc =>
  Doc.concat(
    text("if "),
    hanging(node.condition),
    text(" "),
    block(node.body),
    node.else === undefined
      ? Doc.empty
      : Doc.concat(
          text(" else "),
          P.isTagged(node.else, "If") ? withTrivia(node.else, ifChain(node.else)) : block(node.else.body)
        )
  )

const clause = (node: Ast.SwitchClause): Doc.Doc => {
  const head =
    node.selectors.length === 1 && node.selectors[0] === "default"
      ? text("default")
      : Doc.concat(
          text("case "),
          Doc.join(
            Arr.map(node.selectors, (sel) => (sel === "default" ? text("default") : expressionIn(sel, listItem))),
            text(", ")
          )
        )
  return withTrivia(node, Doc.concat(head, text(" "), block(node.body)))
}

const continuing = (node: Ast.Continuing): Doc.Doc =>
  withTrivia(
    node,
    Doc.concat(
      text("continuing "),
      block(
        node.body,
        ...(node.breakIf === undefined ? [] : [semi(Doc.concat(text("break if "), hanging(node.breakIf)))])
      )
    )
  )

/**
 * Prints a statement, with its comments.
 *
 * @since 0.0.0
 * @category printing
 */
export const statement = (node: Ast.Statement): Doc.Doc =>
  withTrivia(
    node,
    Match.valueTags(node, {
      Let: (s) => semi(simple(s)),
      Const: (s) => semi(simple(s)),
      Var: (s) => semi(simple(s)),
      Assign: (s) => semi(simple(s)),
      PhonyAssign: (s) => semi(simple(s)),
      Increment: (s) => semi(simple(s)),
      Decrement: (s) => semi(simple(s)),
      CallStatement: (s) => semi(simple(s)),
      Block: (s) => block(s.body),
      If: ifChain,
      Switch: (s) =>
        Doc.concat(text("switch "), hanging(s.selector), text(" "), block([], ...Arr.map(s.clauses, clause))),
      Loop: (s) =>
        Doc.concat(text("loop "), block(s.body, ...(s.continuing === undefined ? [] : [continuing(s.continuing)]))),
      For: (s) =>
        Doc.concat(
          text("for ("),
          s.init === undefined ? Doc.empty : simple(s.init),
          text(";"),
          s.condition === undefined ? Doc.empty : Doc.concat(text(" "), hanging(s.condition)),
          text(";"),
          s.update === undefined ? Doc.empty : Doc.concat(text(" "), simple(s.update)),
          text(") "),
          block(s.body)
        ),
      While: (s) => Doc.concat(text("while "), hanging(s.condition), text(" "), block(s.body)),
      Break: () => text("break;"),
      Continue: () => text("continue;"),
      Return: (s) => semi(s.value === undefined ? text("return") : Doc.concat(text("return "), hanging(s.value))),
      Discard: () => text("discard;"),
      ConstAssert: (s) => semi(Doc.concat(text("const_assert "), hanging(s.condition)))
    })
  )

// ---------------------------------------------------------------------------
// Module scope
// ---------------------------------------------------------------------------

const diagnosticControl = (control: Declaration.DiagnosticControl): Doc.Doc =>
  text(
    `(${control.severity}, ${control.namespace === undefined ? "" : `${control.namespace.text}.`}${control.rule.text})`
  )

/**
 * Prints an attribute.
 *
 * @since 0.0.0
 * @category printing
 */
export const attribute = (node: Declaration.Attribute): Doc.Doc =>
  Match.valueTags(node, {
    ValueAttribute: (a) => Doc.concat(text(`@${a.name}`), args([a.value])),
    FlagAttribute: (a) => text(`@${a.name}`),
    Builtin: (a) => text(`@builtin(${a.value})`),
    Interpolate: (a) => text(`@interpolate(${a.type}${a.sampling === undefined ? "" : `, ${a.sampling}`})`),
    WorkgroupSize: (a) =>
      Doc.concat(
        text("@workgroup_size"),
        args([a.x, ...(a.y === undefined ? [] : [a.y]), ...(a.z === undefined ? [] : [a.z])])
      ),
    DiagnosticAttribute: (a) => Doc.concat(text("@diagnostic"), diagnosticControl(a.control))
  })

// Attributes on the same line as what they annotate, each followed by a space.
const inlineAttributes = (node: { readonly attributes?: ReadonlyArray<Declaration.Attribute> }): Doc.Doc =>
  Doc.concat(...Arr.map(node.attributes ?? [], (a) => Doc.concat(attribute(a), text(" "))))

const names = (ids: ReadonlyArray<{ readonly text: string }>): string => Arr.map(ids, (id) => id.text).join(", ")

/**
 * Prints a directive.
 *
 * @since 0.0.0
 * @category printing
 */
export const directive = (node: Declaration.Directive): Doc.Doc =>
  withTrivia(
    node,
    Match.valueTags(node, {
      Enable: (d) => text(`enable ${names(d.extensions)};`),
      Requires: (d) => text(`requires ${names(d.features)};`),
      Diagnostic: (d) => semi(Doc.concat(text("diagnostic"), diagnosticControl(d.control)))
    })
  )

const member = (node: Declaration.StructMember): Doc.Doc =>
  withTrivia(node, Doc.concat(inlineAttributes(node), text(`${node.name.text}: `), type(node.type), text(",")))

const param = (node: Declaration.Param): Doc.Doc =>
  Doc.concat(inlineAttributes(node), text(`${node.name.text}: `), type(node.type))

const fn = (node: Declaration.Fn): Doc.Doc => {
  const attributes = node.attributes ?? []
  return Doc.concat(
    // Entry point and other function attributes go on their own line.
    Arr.isReadonlyArrayNonEmpty(attributes)
      ? Doc.concat(Doc.join(Arr.map(attributes, attribute), text(" ")), Doc.hardline)
      : Doc.empty,
    text(`fn ${node.name.text}`),
    list(Arr.map(node.params, param), "(", ")"),
    node.returns === undefined
      ? Doc.empty
      : Doc.concat(text(" -> "), inlineAttributes(node.returns), type(node.returns.type)),
    text(" "),
    block(node.body)
  )
}

const globalVar = (node: Declaration.GlobalVar): Doc.Doc => {
  const template =
    node.addressSpace === undefined
      ? ""
      : `<${node.addressSpace}${node.access === undefined ? "" : `, ${node.access}`}>`
  const head = Doc.concat(inlineAttributes(node), typed(`var${template}`, node.name.text, node))
  return semi(node.value === undefined ? head : assigned(head, "=", node.value))
}

const override = (node: Declaration.Override): Doc.Doc => {
  const head = Doc.concat(inlineAttributes(node), typed("override", node.name.text, node))
  return semi(node.value === undefined ? head : assigned(head, "=", node.value))
}

/**
 * Prints a module-scope declaration, with its comments.
 *
 * @since 0.0.0
 * @category printing
 */
export const declaration = (node: Declaration.Declaration): Doc.Doc =>
  Match.valueTags(node, {
    Struct: (d) =>
      withTrivia(
        d,
        Doc.concat(
          text(`struct ${d.name.text} {`),
          Doc.indent(Doc.concat(Doc.hardline, Doc.join(Arr.map(d.members, member), Doc.hardline))),
          Doc.hardline,
          text("}")
        )
      ),
    Fn: (d) => withTrivia(d, fn(d)),
    GlobalVar: (d) => withTrivia(d, globalVar(d)),
    Override: (d) => withTrivia(d, override(d)),
    Alias: (d) => withTrivia(d, Doc.concat(text(`alias ${d.name.text} = `), type(d.type), text(";"))),
    Const: statement,
    ConstAssert: statement
  })

const blankLine = Doc.concat(Doc.hardline, Doc.hardline)

/**
 * Prints a whole module: the directives one per line, then the declarations
 * separated by blank lines. Wrap it in a `SourceFile` to add a final newline.
 *
 * @since 0.0.0
 * @category printing
 */
export const module = (node: Declaration.Module): Doc.Doc =>
  Doc.join(
    Arr.filter(
      [
        Doc.join(Arr.map(node.directives, directive), Doc.hardline),
        Doc.join(Arr.map(node.declarations, declaration), blankLine)
      ],
      (doc) => !Eq.equals(doc, Doc.empty)
    ),
    blankLine
  )
