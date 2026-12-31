// Checks printed source with the TypeScript compiler's parser, in-process, so
// the check needs no external tool and runs everywhere.
import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import ts from "typescript"

const options: ts.CompilerOptions = {
  noLib: true,
  noResolve: true,
  types: [],
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  jsx: ts.JsxEmit.Preserve
}

const describe = (diagnostic: ts.Diagnostic): string => {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
  if (diagnostic.file === undefined || diagnostic.start === undefined) {
    return message
  }
  const { line, character } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start)
  return `${diagnostic.file.fileName}:${line + 1}:${character + 1}: TS${diagnostic.code}: ${message}`
}

// Type errors that happen to have grammar-range codes.
const typeErrorCodes = HashSet.make(
  // An expression of type 'void' cannot be tested for truthiness.
  1345
)

// Codes 1000–1999 are syntax and grammar errors; the checker reports some of
// them (strict mode names, misplaced modifiers), so its diagnostics are read
// too and everything else (unresolved names, types) is ignored.
const isGrammarError = (diagnostic: ts.Diagnostic): boolean =>
  diagnostic.code >= 1000 && diagnostic.code < 2000 && !HashSet.has(typeErrorCodes, diagnostic.code)

/**
 * Parses each source, keyed by a file name such as `"literals.ts"` (the
 * extension picks TypeScript, TSX or a declaration file), and returns its
 * syntax and grammar errors as `file:line:column: TScode: message`. An empty
 * array means every file parsed.
 */
export const errors = (sources: Record.ReadonlyRecord<string, string>): ReadonlyArray<string> => {
  const host = ts.createCompilerHost(options)
  const files = Record.map(sources, (text, name) => ts.createSourceFile(name, text, ts.ScriptTarget.ESNext, true))
  const program = ts.createProgram({
    rootNames: Record.keys(sources),
    options,
    host: { ...host, getSourceFile: (name) => files[name], fileExists: (name) => Record.has(files, name) }
  })
  return Array.map(
    Array.filter([...program.getSyntacticDiagnostics(), ...program.getSemanticDiagnostics()], isGrammarError),
    describe
  )
}

/** A literal value the tests read back. */
export type LiteralValue = string | number | bigint

const valueOf = (node: ts.Expression): Option.Option<LiteralValue> => {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return Option.some(node.text)
  }
  if (ts.isNumericLiteral(node)) {
    return Option.some(Number(node.text))
  }
  if (ts.isBigIntLiteral(node)) {
    return Option.some(BigInt(node.text.slice(0, -1)))
  }
  return ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken
    ? Option.flatMap(valueOf(node.operand), (operand) =>
        Predicate.isString(operand) ? Option.none() : Option.some(-operand)
      )
    : Option.none()
}

/**
 * Reads a printed string, template, number or bigint literal back with the
 * TypeScript parser, or `None` if `expression` isn't one.
 */
export const literalValue = (expression: string): Option.Option<LiteralValue> => {
  const file = ts.createSourceFile("value.ts", `x = ${expression}`, ts.ScriptTarget.ESNext)
  const statement = file.statements[0]
  return statement !== undefined && ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression)
    ? valueOf(statement.expression.right)
    : Option.none()
}

const checkOptions: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  types: [],
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  verbatimModuleSyntax: true,
  noUnusedLocals: true,
  exactOptionalPropertyTypes: true,
  jsx: ts.JsxEmit.Preserve
}

/**
 * The timeout for a test that calls `checkErrors`. Loading the standard
 * library blocks the event loop for seconds on a busy machine, so such tests
 * also run in a suite with `concurrent: false`, where they don't stall the timers of
 * concurrent tests.
 */
export const checkTimeout = 60_000

/**
 * Type-checks sources (which may import each other by relative path) with
 * the TypeScript compiler, in strict mode against the standard library, and
 * returns every error.
 */
export const checkErrors = (sources: Record.ReadonlyRecord<string, string>): ReadonlyArray<string> => {
  const host = ts.createCompilerHost(checkOptions)
  // Absolute paths, so relative imports between the sources resolve.
  const files = Record.fromEntries(
    Array.map(Record.toEntries(sources), ([name, text]) => {
      const path = `/virtual/${name}`
      return [path, ts.createSourceFile(path, text, ts.ScriptTarget.ESNext, true)] as const
    })
  )
  const program = ts.createProgram({
    rootNames: Record.keys(files),
    options: checkOptions,
    host: {
      ...host,
      getSourceFile: (name, languageVersion) =>
        Option.getOrElse(Record.get(files, name), () => host.getSourceFile(name, languageVersion)),
      fileExists: (name) => Record.has(files, name) || host.fileExists(name),
      directoryExists: (name) => name.startsWith("/virtual") || (host.directoryExists?.(name) ?? false)
    }
  })
  return Array.map(ts.getPreEmitDiagnostics(program), describe)
}

const jsxLineBreak = /\r\n|[\r\n\u2028\u2029]/
const jsxEntity = /&(?:amp|lt|gt|quot|#(\d+));/g
const namedEntities: Record.ReadonlyRecord<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' }

const decodeEntities = (text: string): string =>
  text.replace(jsxEntity, (entity, code?: string) =>
    code === undefined ? (namedEntities[entity] ?? entity) : String.fromCodePoint(Number(code))
  )

const isBlank = (line: string): boolean => /^[\s\u0085\u200B]*$/u.test(line)

const unparenthesized = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) ? unparenthesized(node.expression) : node

// JSX text as an element receives it: whitespace next to a line break goes,
// lines that are left join with a space, and entities are decoded.
const cleanJsxText = (raw: string): string => {
  const lines = raw.split(jsxLineBreak)
  const lastNonBlank = Option.getOrElse(
    Array.findLastIndex(lines, (line) => !isBlank(line)),
    () => 0
  )
  return Array.map(lines, (line, index) => {
    const start = index === 0 ? line : line.replace(/^[\s\u0085\u200B]+/u, "")
    const trimmed = index === lines.length - 1 ? start : start.replace(/[\s\u0085\u200B]+$/u, "")
    return trimmed === "" ? "" : index === lastNonBlank ? trimmed : `${trimmed} `
  }).join("")
}

/**
 * Parses `source`, a single JSX element, as TSX and returns the text its
 * children amount to: text as the element receives it, string expressions
 * as their value, and other children as `<>`. `None` if it doesn't parse.
 */
export const jsxChildText = (source: string): Option.Option<string> => {
  const file = ts.createSourceFile("child.tsx", `(${source});`, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX)
  const statement = file.statements[0]
  if (statement === undefined || !ts.isExpressionStatement(statement)) return Option.none()
  const expression = unparenthesized(statement.expression)
  if (!ts.isJsxElement(expression)) return Option.none()
  return Option.some(
    Array.map(expression.children, (child) =>
      ts.isJsxText(child)
        ? decodeEntities(cleanJsxText(child.text))
        : ts.isJsxExpression(child) && child.expression !== undefined && ts.isStringLiteral(child.expression)
          ? child.expression.text
          : "<>"
    ).join("")
  )
}
