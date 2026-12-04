/**
 * Prints Rust syntax trees to a `Doc`, which `Printer.print` from the core
 * package lays out. Every node prints: anything invalid was refused when the
 * node was made.
 *
 * @since 0.0.0
 */
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import type * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Arr from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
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

const identOrKeyword = (id: Identifier.Identifier | string): Doc.Doc => (P.isString(id) ? Doc.text(id) : ident(id))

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
    Arr.map(node.segments, (segment) =>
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
  Arr.every(bytes, (byte) => byte < 0x80)
    ? Option.some(Arr.map(bytes, (byte) => String.fromCharCode(byte)).join(""))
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
    Arr.map(Trivia.lines(comment), (line) => Doc.text(line === "" ? marker : `${marker} ${line}`)),
    Doc.hardline
  )

// Block comments nest in Rust, so `/* a /* b */ c */` is one comment. Text
// whose delimiters don't balance would end the comment early, or never.
const isBalanced = (text: string): boolean => {
  const final = Arr.reduce(Array.from(text.matchAll(/\/\*|\*\//g)), 0, (depth, [token]) =>
    depth < 0 ? depth : depth + (token === "/*" ? 1 : -1)
  )
  return final === 0
}

const comment: (node: Trivia.Comment) => Doc.Doc = Match.type<Trivia.Comment>().pipe(
  Match.tagsExhaustive({
    LineComment: (node) => commentLines("//", node),
    BlockComment: (node) =>
      isBalanced(node.text)
        ? Doc.concat(Doc.text("/* "), Doc.join(Arr.map(Trivia.lines(node), Doc.text), Doc.hardline), Doc.text(" */"))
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
        ...Arr.map(trivia.leading, (leading) => Doc.concat(comment(leading), Doc.hardline)),
        doc,
        ...Arr.map(trivia.trailing, trailingComment)
      )
  })

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

// A comma-separated list in brackets: on one line when it fits, otherwise one
// item per line with a trailing comma.
const list = (open: string, close: string, items: ReadonlyArray<Doc.Doc>): Doc.Doc =>
  Arr.isReadonlyArrayNonEmpty(items)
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

/**
 * Prints an expression.
 *
 * @since 0.0.0
 * @category expressions
 */
export const expr: (node: Ast.Expr) => Doc.Doc = Match.type<Ast.Expr>().pipe(
  Match.tagsExhaustive({
    ExprLit: (node) => literal(node.lit),
    ExprPath: (node) => qualifiedPath(node, "expr")
  })
)

// A const generic argument or default must be a literal or a lone name;
// anything else is written as a block.
const constArg = (value: Ast.Expr): Doc.Doc =>
  Match.valueTags(value, {
    ExprLit: expr,
    ExprPath: (node) =>
      node.qself === undefined &&
      !node.path.leadingColon &&
      node.path.segments.length === 1 &&
      node.path.segments[0].arguments === undefined
        ? expr(node)
        : Doc.concat(Doc.text("{ "), expr(node), Doc.text(" }"))
  })

// ---------------------------------------------------------------------------
// Generic arguments
// ---------------------------------------------------------------------------

const angleArguments = (node: Ast.AngleBracketedGenericArguments): Doc.Doc =>
  list("<", ">", Arr.map(node.args, genericArgument))

const pathArguments = (node: Ast.PathArguments, style: PathStyle): Doc.Doc =>
  Match.valueTags(node, {
    AngleBracketedGenericArguments: (args) =>
      Doc.concat(style === "expr" ? Doc.text("::") : Doc.empty, angleArguments(args)),
    ParenthesizedGenericArguments: (args) => Doc.concat(list("(", ")", Arr.map(args.inputs, type)), returnType(args))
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
    : Doc.concat(Doc.text("for"), list("<", ">", Arr.map(node.lifetimes.lifetimes, lifetimeParam)), Doc.text(" "))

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
          Arr.map(node.params, (param) => (P.isTagged(param, "Lifetime") ? lifetime(param) : ident(param)))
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
  plusSeparated(Arr.map(nodes, typeParamBound))

const lifetimeParam = (node: Ast.LifetimeParam): Doc.Doc =>
  Doc.concat(
    lifetime(node.lifetime),
    Arr.isReadonlyArrayNonEmpty(node.bounds)
      ? Doc.concat(Doc.text(": "), plusSeparated(Arr.map(node.bounds, lifetime)))
      : Doc.empty
  )

const genericParam: (node: Ast.GenericParam) => Doc.Doc = Match.type<Ast.GenericParam>().pipe(
  Match.tagsExhaustive({
    LifetimeParam: lifetimeParam,
    TypeParam: (node) =>
      Doc.concat(
        ident(node.ident),
        Arr.isReadonlyArrayNonEmpty(node.bounds) ? Doc.concat(Doc.text(": "), bounds(node.bounds)) : Doc.empty,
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
  Arr.isReadonlyArrayNonEmpty(node.params) ? list("<", ">", Arr.map(node.params, genericParam)) : Doc.empty

const wherePredicate: (node: Ast.WherePredicate) => Doc.Doc = Match.type<Ast.WherePredicate>().pipe(
  Match.tagsExhaustive({
    PredicateLifetime: (node) =>
      Doc.concat(lifetime(node.lifetime), Doc.text(": "), plusSeparated(Arr.map(node.bounds, lifetime))),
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
  Arr.isReadonlyArrayNonEmpty(node.whereClause)
    ? Doc.group(
        Doc.concat(
          Doc.line,
          Doc.text("where"),
          Doc.indent(
            Doc.concat(
              Doc.line,
              Doc.join(Arr.map(node.whereClause, wherePredicate), Doc.concat(Doc.text(","), Doc.line)),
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
        list("(", ")", [...Arr.map(node.inputs, bareFnArg), ...(node.variadic === true ? [Doc.text("...")] : [])]),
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
        : list("(", ")", Arr.map(node.elems, type))
  })
)

// After `&`, `*const`, `->` and before a bound's `:`, a `+` would bind to the
// outer syntax, so `impl`/`dyn` types with several bounds need parentheses:
// `&(dyn Read + Send)`.
const typeNoPlus = (node: Ast.Type): Doc.Doc =>
  (P.isTagged(node, "TypeImplTrait") || P.isTagged(node, "TypeTraitObject")) && node.bounds.length > 1
    ? Doc.concat(Doc.text("("), type(node), Doc.text(")"))
    : type(node)
