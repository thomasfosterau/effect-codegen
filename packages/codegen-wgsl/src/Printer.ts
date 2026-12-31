/**
 * Turns WGSL syntax into documents. Printing is total: every node that can be
 * built prints as valid WGSL syntax, with the parentheses the grammar needs.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Array from "effect/Array"
import * as Equal from "effect/Equal"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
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
    Scalar: (scalar) => text(scalar.kind),
    Vector: (vector) => templated(`vec${vector.size}`, [text(vector.component)]),
    Matrix: (matrix) => templated(`mat${matrix.columns}x${matrix.rows}`, [text(matrix.component)]),
    Atomic: (atomic) => templated("atomic", [text(atomic.component)]),
    ArrayType: (arrayType) =>
      templated(
        "array",
        arrayType.count === undefined
          ? [type(arrayType.element)]
          : [type(arrayType.element), templateExpression(arrayType.count)]
      ),
    Pointer: (pointer) =>
      templated("ptr", [
        text(pointer.addressSpace),
        type(pointer.store),
        ...(pointer.access === undefined ? [] : [text(pointer.access)])
      ]),
    Sampler: (sampler) => text(sampler.comparison ? "sampler_comparison" : "sampler"),
    SampledTexture: (sampledTexture) =>
      templated(`texture_${sampledTexture.dimension}`, [text(sampledTexture.sampled)]),
    MultisampledTexture: (multisampledTexture) =>
      templated("texture_multisampled_2d", [text(multisampledTexture.sampled)]),
    DepthTexture: (depthTexture) => text(`texture_depth_${depthTexture.dimension}`),
    StorageTexture: (storageTexture) =>
      templated(`texture_storage_${storageTexture.dimension}`, [
        text(storageTexture.format),
        text(storageTexture.access)
      ]),
    ExternalTexture: () => text("texture_external"),
    TypeName: (typeName) => text(typeName.name.text)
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
    Array.map(items, (item) => expressionIn(item, listItem)),
    "(",
    ")"
  )

// Template arguments end at the first top-level `>`, so any operator
// expression inside one is parenthesised.
const templateExpression = (expr: Ast.Expression): Doc.Doc =>
  Predicate.isTagged(expr, "Binary") ? parens(expressionIn(expr, top)) : expressionIn(expr, top)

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
  if (Predicate.isTagged(child, "Unary")) return child.op === op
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
          : Doc.concat(text("<"), Doc.join(Array.map(call.templateArgs, templateArg), text(", ")), text(">")),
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
  Predicate.isTagged(comment, "BlockComment") && !comment.text.includes("/*") && !comment.text.includes("*/")
    ? [`/* ${comment.text} */`]
    : Array.map(Trivia.lines(comment), (line) => (line === "" ? "//" : `// ${line}`))

const withTrivia = (node: { readonly trivia?: Trivia.Trivia }, doc: Doc.Doc): Doc.Doc => {
  if (node.trivia === undefined) return doc
  const leading = Array.flatMap(node.trivia.leading, (comment) =>
    Array.map(commentLines(comment), (line) => Doc.concat(text(line), Doc.hardline))
  )
  const trailing = Array.map(node.trivia.trailing, (comment) =>
    Doc.lineSuffix(text(` ${commentLines(comment).join(" ")}`))
  )
  return Doc.concat(...leading, doc, ...trailing)
}

const block = (body: ReadonlyArray<Ast.Statement>, ...tail: ReadonlyArray<Doc.Doc>): Doc.Doc => {
  const items = [...Array.map(body, statement), ...tail]
  return Array.isArrayNonEmpty(items)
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
  Predicate.isTagged(value, "Call") || Predicate.isTagged(value, "Construct")
    ? Doc.concat(head, text(` ${op} `), expression(value))
    : Doc.group(Doc.concat(head, text(` ${op}`), Doc.indent(Doc.concat(Doc.line, expression(value)))))

// The statements a `for` header holds, without their semicolons or comments.
const simple = (node: Ast.ForInit): Doc.Doc =>
  Match.valueTags(node, {
    Let: (state) => assigned(typed("let", state.name.text, state), "=", state.value),
    Const: (state) => assigned(typed("const", state.name.text, state), "=", state.value),
    Var: (state) =>
      state.value === undefined
        ? typed("var", state.name.text, state)
        : assigned(typed("var", state.name.text, state), "=", state.value),
    Assign: (assign) => assigned(expression(assign.target), assign.op, assign.value),
    PhonyAssign: (phonyAssign) => assigned(text("_"), "=", phonyAssign.value),
    Increment: (increment) => Doc.concat(expression(increment.target), text("++")),
    Decrement: (decrement) => Doc.concat(expression(decrement.target), text("--")),
    CallStatement: (callStatement) => expression(callStatement.call)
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
          Predicate.isTagged(node.else, "If") ? withTrivia(node.else, ifChain(node.else)) : block(node.else.body)
        )
  )

const clause = (node: Ast.SwitchClause): Doc.Doc => {
  const head =
    node.selectors.length === 1 && node.selectors[0] === "default"
      ? text("default")
      : Doc.concat(
          text("case "),
          Doc.join(
            Array.map(node.selectors, (sel) => (sel === "default" ? text("default") : expressionIn(sel, listItem))),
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
      Let: (state) => semi(simple(state)),
      Const: (state) => semi(simple(state)),
      Var: (state) => semi(simple(state)),
      Assign: (assign) => semi(simple(assign)),
      PhonyAssign: (phonyAssign) => semi(simple(phonyAssign)),
      Increment: (increment) => semi(simple(increment)),
      Decrement: (decrement) => semi(simple(decrement)),
      CallStatement: (callStatement) => semi(simple(callStatement)),
      Block: (state) => block(state.body),
      If: ifChain,
      Switch: (state) =>
        Doc.concat(text("switch "), hanging(state.selector), text(" "), block([], ...Array.map(state.clauses, clause))),
      Loop: (loop) =>
        Doc.concat(
          text("loop "),
          block(loop.body, ...(loop.continuing === undefined ? [] : [continuing(loop.continuing)]))
        ),
      For: (state) =>
        Doc.concat(
          text("for ("),
          state.init === undefined ? Doc.empty : simple(state.init),
          text(";"),
          state.condition === undefined ? Doc.empty : Doc.concat(text(" "), hanging(state.condition)),
          text(";"),
          state.update === undefined ? Doc.empty : Doc.concat(text(" "), simple(state.update)),
          text(") "),
          block(state.body)
        ),
      While: (state) => Doc.concat(text("while "), hanging(state.condition), text(" "), block(state.body)),
      Break: () => text("break;"),
      Continue: () => text("continue;"),
      Return: (state) =>
        semi(state.value === undefined ? text("return") : Doc.concat(text("return "), hanging(state.value))),
      Discard: () => text("discard;"),
      ConstAssert: (constAssert) => semi(Doc.concat(text("const_assert "), hanging(constAssert.condition)))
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
    ValueAttribute: (valueAttribute) => Doc.concat(text(`@${valueAttribute.name}`), args([valueAttribute.value])),
    FlagAttribute: (flagAttribute) => text(`@${flagAttribute.name}`),
    Builtin: (builtin) => text(`@builtin(${builtin.value})`),
    Interpolate: (interpolate) =>
      text(`@interpolate(${interpolate.type}${interpolate.sampling === undefined ? "" : `, ${interpolate.sampling}`})`),
    WorkgroupSize: (workgroupSize) =>
      Doc.concat(
        text("@workgroup_size"),
        args([
          workgroupSize.x,
          ...(workgroupSize.y === undefined ? [] : [workgroupSize.y]),
          ...(workgroupSize.z === undefined ? [] : [workgroupSize.z])
        ])
      ),
    DiagnosticAttribute: (diagnosticAttribute) =>
      Doc.concat(text("@diagnostic"), diagnosticControl(diagnosticAttribute.control))
  })

// Attributes on the same line as what they annotate, each followed by a space.
const inlineAttributes = (node: { readonly attributes?: ReadonlyArray<Declaration.Attribute> }): Doc.Doc =>
  Doc.concat(...Array.map(node.attributes ?? [], (value) => Doc.concat(attribute(value), text(" "))))

const names = (ids: ReadonlyArray<{ readonly text: string }>): string => Array.map(ids, (id) => id.text).join(", ")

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
      Enable: (enable) => text(`enable ${names(enable.extensions)};`),
      Requires: (requires) => text(`requires ${names(requires.features)};`),
      Diagnostic: (diagnostic) => semi(Doc.concat(text("diagnostic"), diagnosticControl(diagnostic.control)))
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
    Array.isReadonlyArrayNonEmpty(attributes)
      ? Doc.concat(Doc.join(Array.map(attributes, attribute), text(" ")), Doc.hardline)
      : Doc.empty,
    text(`fn ${node.name.text}`),
    list(Array.map(node.params, param), "(", ")"),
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
    Struct: (struct) =>
      withTrivia(
        struct,
        Doc.concat(
          text(`struct ${struct.name.text} {`),
          Doc.indent(Doc.concat(Doc.hardline, Doc.join(Array.map(struct.members, member), Doc.hardline))),
          Doc.hardline,
          text("}")
        )
      ),
    Fn: (data) => withTrivia(data, fn(data)),
    GlobalVar: (data) => withTrivia(data, globalVar(data)),
    Override: (data) => withTrivia(data, override(data)),
    Alias: (alias) => withTrivia(alias, Doc.concat(text(`alias ${alias.name.text} = `), type(alias.type), text(";"))),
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
    Array.filter(
      [
        Doc.join(Array.map(node.directives, directive), Doc.hardline),
        Doc.join(Array.map(node.declarations, declaration), blankLine)
      ],
      (doc) => !Equal.equals(doc, Doc.empty)
    ),
    blankLine
  )
