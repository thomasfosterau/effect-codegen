// Writes an expression's tree structure as an S-expression, both for our nodes
// and for what the TypeScript parser reads back from printed source, so a
// test can check the printer's parentheses keep the tree it was given.
import type * as Ast from "@thomasfosterau/effect-codegen-typescript/Ast"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import ts from "typescript"

const form = (...parts: ReadonlyArray<string>): string => `(${parts.join(" ")})`

const argumentTree = (node: Ast.Expression | Ast.SpreadElement): string =>
  Predicate.isTagged(node, "SpreadElement") ? form("...", tree(node.expression)) : tree(node)

/** The tree of one of our expressions, for the kinds the tree tests build. */
export const tree = (node: Ast.Expression): string =>
  Match.value(node).pipe(
    Match.tags({
      IdentifierReference: (reference) => reference.name.text,
      NumericLiteral: (literal) => (literal.value < 0 ? form("-", String(-literal.value)) : String(literal.value)),
      StringLiteral: (literal) => `"${literal.value}"`,
      BinaryExpression: (binary) => form(binary.operator, tree(binary.left), tree(binary.right)),
      PrefixUnaryExpression: (prefix) => form(prefix.operator, tree(prefix.operand)),
      PostfixUnaryExpression: (postfix) => form(tree(postfix.operand), postfix.operator),
      ConditionalExpression: (conditional) =>
        form("?", tree(conditional.condition), tree(conditional.whenTrue), tree(conditional.whenFalse)),
      CallExpression: (call) =>
        form(call.isOptional ? "?.call" : "call", tree(call.expression), ...Array.map(call.arguments, argumentTree)),
      NewExpression: (construct) =>
        form("new", tree(construct.expression), ...Array.map(construct.arguments, argumentTree)),
      PropertyAccessExpression: (access) =>
        form(
          access.isOptional ? "?." : ".",
          tree(access.expression),
          Predicate.isTagged(access.name, "PrivateIdentifier") ? `#${access.name.name.text}` : access.name.text
        ),
      ElementAccessExpression: (access) =>
        form(access.isOptional ? "?.[]" : "[]", tree(access.expression), tree(access.argumentExpression)),
      ArrowFunction: (arrow) => form("=>", Predicate.isTagged(arrow.body, "Block") ? "{}" : tree(arrow.body)),
      AwaitExpression: (operation) => form("await", tree(operation.expression)),
      TypeOfExpression: (operation) => form("typeof", tree(operation.expression)),
      VoidExpression: (operation) => form("void", tree(operation.expression)),
      DeleteExpression: (operation) => form("delete", tree(operation.expression)),
      AsExpression: (as) => form("as", tree(as.expression)),
      SatisfiesExpression: (satisfies) => form("satisfies", tree(satisfies.expression)),
      NonNullExpression: (nonNull) => form("!", tree(nonNull.expression)),
      ObjectLiteralExpression: () => "{}",
      FunctionExpression: () => "function",
      TemplateExpression: () => "`",
      TaggedTemplateExpression: (tagged) => form("tag", tree(tagged.tag))
    }),
    Match.orElse((other) => `<${other._tag}>`)
  )

const tsArgument = (node: ts.Expression): string =>
  ts.isSpreadElement(node) ? form("...", tsTree(node.expression)) : tsTree(node)

const token = (kind: ts.SyntaxKind): string => ts.tokenToString(kind) ?? ts.SyntaxKind[kind]

const tsTree = (node: ts.Expression): string => {
  if (ts.isParenthesizedExpression(node)) return tsTree(node.expression)
  if (ts.isIdentifier(node)) return node.text
  if (ts.isNumericLiteral(node)) return String(Number(node.text))
  if (ts.isStringLiteral(node)) return `"${node.text}"`
  if (ts.isBinaryExpression(node)) return form(token(node.operatorToken.kind), tsTree(node.left), tsTree(node.right))
  if (ts.isPrefixUnaryExpression(node)) return form(token(node.operator), tsTree(node.operand))
  if (ts.isPostfixUnaryExpression(node)) return form(tsTree(node.operand), token(node.operator))
  if (ts.isConditionalExpression(node)) {
    return form("?", tsTree(node.condition), tsTree(node.whenTrue), tsTree(node.whenFalse))
  }
  if (ts.isCallExpression(node)) {
    return form(
      node.questionDotToken === undefined ? "call" : "?.call",
      tsTree(node.expression),
      ...Array.map(node.arguments, tsArgument)
    )
  }
  if (ts.isNewExpression(node))
    return form("new", tsTree(node.expression), ...Array.map(node.arguments ?? [], tsArgument))
  if (ts.isPropertyAccessExpression(node)) {
    return form(node.questionDotToken === undefined ? "." : "?.", tsTree(node.expression), node.name.text)
  }
  if (ts.isElementAccessExpression(node)) {
    return form(
      node.questionDotToken === undefined ? "[]" : "?.[]",
      tsTree(node.expression),
      tsTree(node.argumentExpression)
    )
  }
  if (ts.isArrowFunction(node)) return form("=>", ts.isBlock(node.body) ? "{}" : tsTree(node.body))
  if (ts.isAwaitExpression(node)) return form("await", tsTree(node.expression))
  if (ts.isTypeOfExpression(node)) return form("typeof", tsTree(node.expression))
  if (ts.isVoidExpression(node)) return form("void", tsTree(node.expression))
  if (ts.isDeleteExpression(node)) return form("delete", tsTree(node.expression))
  if (ts.isAsExpression(node)) return form("as", tsTree(node.expression))
  if (ts.isSatisfiesExpression(node)) return form("satisfies", tsTree(node.expression))
  if (ts.isNonNullExpression(node)) return form("!", tsTree(node.expression))
  if (ts.isObjectLiteralExpression(node)) return "{}"
  if (ts.isFunctionExpression(node)) return "function"
  if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) return "`"
  if (ts.isTaggedTemplateExpression(node)) return form("tag", tsTree(node.tag))
  return `<${ts.SyntaxKind[node.kind]}>`
}

/**
 * Parses `source` as one expression statement (with its semicolon) in an
 * async function, so `await` is an operator, and writes its tree, or
 * `None` if it isn't one.
 */
export const parsedTree = (source: string): Option.Option<string> => {
  const file = ts.createSourceFile("tree.ts", `async function f() {\n${source}\n}`, ts.ScriptTarget.ESNext)
  const fn = file.statements[0]
  const statements = fn !== undefined && ts.isFunctionDeclaration(fn) ? (fn.body?.statements ?? []) : []
  const [statement, ...rest] = statements
  return statement !== undefined && Array.isReadonlyArrayEmpty(rest) && ts.isExpressionStatement(statement)
    ? Option.some(tsTree(statement.expression))
    : Option.none()
}
