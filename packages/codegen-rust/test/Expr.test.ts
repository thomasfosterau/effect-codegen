import { describe, expect, it } from "@effect/vitest"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Printer from "@thomasfosterau/effect-codegen/Printer"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Ast from "@thomasfosterau/effect-codegen-rust/Ast"
import * as RustPrinter from "@thomasfosterau/effect-codegen-rust/Printer"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { generic, id, int, lt, path, seg, ty, variable } from "./support/build.ts"
import { describeRust, parseErrors } from "./support/rustfmt.ts"

const print = (node: Ast.Expr, width = 80) => Printer.print(RustPrinter.expr(node), { width })
const printBlock = (node: Ast.Block, width = 80) => Printer.print(RustPrinter.block(node), { width })

const firstExprPath = variable("x")
const secondExprPath = variable("y")
const str = (value: string) => new Ast.ExprLit({ lit: new Ast.LitStr({ value: new Literal.StringLiteral({ value }) }) })
const bin = (left: Ast.Expr, op: Ast.BinOp, right: Ast.Expr) => new Ast.ExprBinary({ left, op, right })
const call = (func: Ast.Expr, ...args: ReadonlyArray<Ast.Expr>) => new Ast.ExprCall({ func, args })
const method = (receiver: Ast.Expr, name: string, ...args: ReadonlyArray<Ast.Expr>) =>
  new Ast.ExprMethodCall({ receiver, method: id(name), args })
const field = (base: Ast.Expr, member: Ast.Member) => new Ast.ExprField({ base, member })
const semi = (expr: Ast.Expr) => new Ast.StmtExpr({ expr, semi: true })
const tail = (expr: Ast.Expr) => new Ast.StmtExpr({ expr, semi: false })
const block = (...stmts: ReadonlyArray<Ast.Stmt>) => new Ast.Block({ stmts })
const blockExpr = (...stmts: ReadonlyArray<Ast.Stmt>) => new Ast.ExprBlock({ block: block(...stmts) })
const bind = (name: string, options: { mutable?: boolean; byRef?: boolean } = {}) =>
  new Ast.PatIdent({ ident: id(name), ...options })
const point = (...fields: ReadonlyArray<Ast.FieldValue>) => new Ast.ExprStruct({ path: path("Point"), fields })
const fieldValue = (name: string, expr: Ast.Expr) => new Ast.FieldValue({ member: id(name), expr })
const matchOn = (expr: Ast.Expr, ...arms: ReadonlyArray<Ast.Arm>) => new Ast.ExprMatch({ expr, arms })
const ifThen = (cond: Ast.Expr, ...stmts: ReadonlyArray<Ast.Stmt>) =>
  new Ast.ExprIf({ cond, thenBranch: block(...stmts) })
const some = (...elems: ReadonlyArray<Ast.Pat>) => new Ast.PatTupleStruct({ path: path("Some"), elems })
const letLocal = (pat: Ast.Pat, expr: Ast.Expr, diverge?: Ast.Block) =>
  new Ast.Local({
    pat,
    init: diverge === undefined ? new Ast.LocalInit({ expr }) : new Ast.LocalInit({ expr, diverge })
  })
const ret = new Ast.ExprReturn({})
const vec = new Ast.Macro({ path: path("vec"), delimiter: "bracket", tokens: "1, 2, 3" })

// Expressions whose printing depends on more than the precedence table.
const examples: ReadonlyArray<readonly [string, Ast.Expr, string]> = [
  [
    "a cast before `<`",
    bin(new Ast.ExprCast({ expr: firstExprPath, ty: ty("usize") }), "<", secondExprPath),
    "(x as usize) < y"
  ],
  [
    "a cast before `<<`",
    bin(bin(firstExprPath, "+", new Ast.ExprCast({ expr: secondExprPath, ty: ty("u8") })), "<<", int(1n)),
    "(x + y as u8) << 1"
  ],
  [
    "a cast before `>`",
    bin(new Ast.ExprCast({ expr: firstExprPath, ty: ty("usize") }), ">", secondExprPath),
    "x as usize > y"
  ],
  ["a called field", call(field(firstExprPath, id("f"))), "(x.f)()"],
  ["a tuple field of an integer", field(int(1n), 0), "(1).0"],
  ["nested tuple fields", field(field(firstExprPath, 1), 0), "x.1.0"],
  ["a method on a negation", method(new Ast.ExprUnary({ op: "-", expr: firstExprPath }), "abs"), "(-x).abs()"],
  [
    "a reference to a range",
    new Ast.ExprReference({ mutable: false, expr: new Ast.ExprRange({ start: firstExprPath, end: secondExprPath }) }),
    "&(x..y)"
  ],
  [
    "a range of ranges",
    new Ast.ExprRange({ start: new Ast.ExprRange({ start: firstExprPath, end: secondExprPath }), end: firstExprPath }),
    "(x..y)..x"
  ],
  [
    "ranges",
    new Ast.ExprTuple({
      elems: [
        new Ast.ExprRange({}),
        new Ast.ExprRange({ start: firstExprPath }),
        new Ast.ExprRange({ end: secondExprPath, inclusive: true })
      ]
    }),
    "(.., x.., ..=y)"
  ],
  ["a closure called", call(new Ast.ExprClosure({ inputs: [], body: firstExprPath })), "(|| x)()"],
  [
    "a closure with a return type",
    new Ast.ExprClosure({
      inputs: [new Ast.ClosureParam({ pat: bind("a"), ty: ty("u8") })],
      output: ty("u8"),
      body: variable("a")
    }),
    "|a: u8| -> u8 {\n  a\n}"
  ],
  [
    "an async move closure",
    new Ast.ExprClosure({
      asyncness: true,
      capture: true,
      inputs: [new Ast.ClosureParam({ pat: new Ast.PatOr({ cases: [bind("a"), bind("b")] }) })],
      body: firstExprPath
    }),
    "async move |(a | b)| x"
  ],
  ["`return` as an operand", bin(ret, "+", firstExprPath), "(return) + x"],
  ["a raw address", new Ast.ExprRawAddr({ mutable: true, expr: firstExprPath }), "&raw mut x"],
  [
    "`?` and `.await`",
    new Ast.ExprTry({ expr: new Ast.ExprAwait({ base: call(variable("fetch")) }) }),
    "fetch().await?"
  ],
  [
    "a turbofish",
    new Ast.ExprMethodCall({
      receiver: variable("iter"),
      method: id("collect"),
      turbofish: new Ast.AngleBracketedGenericArguments({ args: [ty(generic("Vec", new Ast.TypeInfer()))] }),
      args: []
    }),
    "iter.collect::<Vec<_>>()"
  ],
  ["an expression path with arguments", call(variable(generic("Vec", ty("u8")), "new")), "Vec::<u8>::new()"],
  [
    "a qualified path",
    call(new Ast.ExprPath({ qself: new Ast.QSelf({ ty: ty("T"), trait: path("Default") }), path: path("default") })),
    "<T as Default>::default()"
  ],
  ["a struct literal", point(fieldValue("x", firstExprPath), fieldValue("y", int(0n))), "Point { x, y: 0 }"],
  [
    "struct update syntax",
    new Ast.ExprStruct({ path: path("Point"), fields: [fieldValue("x", int(1n))], rest: variable("base") }),
    "Point { x: 1, ..base }"
  ],
  ["a struct literal in an `if`", ifThen(bin(firstExprPath, "==", point())), "if x == (Point {}) {}"],
  ["a struct literal in a `match`", matchOn(point()), "match (Point {}) {}"],
  ["a struct literal in a call in an `if`", ifThen(call(variable("f"), point())), "if f(Point {}) {}"],
  [
    "a let chain",
    ifThen(bin(new Ast.ExprLet({ pat: some(bind("v")), expr: firstExprPath }), "&&", bin(variable("v"), ">", int(0n)))),
    "if let Some(v) = x && v > 0 {}"
  ],
  [
    "a lazy boolean in a `let` condition",
    ifThen(new Ast.ExprLet({ pat: bind("a"), expr: bin(firstExprPath, "||", secondExprPath) })),
    "if let a = (x || y) {}"
  ],
  ["`if let` with a struct", ifThen(new Ast.ExprLet({ pat: bind("p"), expr: point() })), "if let p = (Point {}) {}"],
  [
    "arrays",
    new Ast.ExprTuple({
      elems: [
        new Ast.ExprArray({ elems: [firstExprPath, secondExprPath] }),
        new Ast.ExprRepeat({ expr: int(0n), len: int(4n) })
      ]
    }),
    "([x, y], [0; 4])"
  ],
  ["a one-element tuple", new Ast.ExprTuple({ elems: [firstExprPath] }), "(x,)"],
  [
    "indexing",
    new Ast.ExprIndex({ expr: new Ast.ExprReference({ mutable: false, expr: firstExprPath }), index: int(0n) }),
    "(&x)[0]"
  ],
  [
    "labelled control flow",
    new Ast.ExprLoop({
      label: lt("outer"),
      body: block(
        semi(new Ast.ExprBreak({ label: lt("outer"), expr: int(1n) })),
        semi(new Ast.ExprContinue({ label: lt("outer") }))
      )
    }),
    "'outer: loop {\n  break 'outer 1;\n  continue 'outer;\n}"
  ],
  ["a macro", new Ast.ExprMacro({ mac: vec }), "vec![1, 2, 3]"],
  [
    "an `else if` chain",
    new Ast.ExprIf({
      cond: firstExprPath,
      thenBranch: block(tail(int(1n))),
      elseBranch: new Ast.ExprIf({
        cond: secondExprPath,
        thenBranch: block(tail(int(2n))),
        elseBranch: block(tail(int(3n)))
      })
    }),
    "if x {\n  1\n} else if y {\n  2\n} else {\n  3\n}"
  ],
  [
    "assignment",
    new Ast.ExprAssign({
      left: new Ast.ExprUnary({ op: "*", expr: firstExprPath }),
      right: new Ast.ExprAssign({ left: secondExprPath, right: int(1n) })
    }),
    "*x = y = 1"
  ],
  [
    "destructuring assignment",
    new Ast.ExprAssign({
      left: new Ast.ExprTuple({ elems: [new Ast.ExprInfer(), firstExprPath] }),
      right: secondExprPath
    }),
    "(_, x) = y"
  ],
  [
    "blocks",
    new Ast.ExprTuple({
      elems: [
        new Ast.ExprUnsafe({ block: block(tail(firstExprPath)) }),
        new Ast.ExprConst({ block: block(tail(int(1n))) }),
        new Ast.ExprAsync({ capture: true, block: block() }),
        new Ast.ExprBlock({ label: lt("a"), block: block() })
      ]
    }),
    "(\n  unsafe {\n    x\n  },\n  const {\n    1\n  },\n  async move {},\n  'a: {},\n)"
  ],
  [
    "loops",
    new Ast.ExprTuple({
      elems: [
        new Ast.ExprWhile({ cond: firstExprPath, body: block() }),
        new Ast.ExprForLoop({
          pat: bind("i"),
          expr: new Ast.ExprRange({ start: int(0n), end: int(9n) }),
          body: block()
        })
      ]
    }),
    "(while x {}, for i in 0..9 {})"
  ]
]

const arm = (pat: Ast.Pat, body: Ast.Expr, guard?: Ast.Expr) =>
  guard === undefined ? new Ast.Arm({ pat, body }) : new Ast.Arm({ pat, body, guard })

const statements = block(
  letLocal(bind("count", { mutable: true }), int(0n)),
  new Ast.Local({ pat: bind("name"), ty: ty("String") }),
  letLocal(some(bind("v")), firstExprPath, block(semi(ret))),
  letLocal(some(bind("p")), point(), block(semi(ret))),
  letLocal(bind("both"), bin(firstExprPath, "&&", secondExprPath), block(semi(ret))),
  semi(bin(matchOn(firstExprPath), "-", int(1n))),
  tail(method(blockExpr(tail(firstExprPath)), "clone")),
  tail(ifThen(firstExprPath)),
  tail(call(variable("tick"))),
  new Ast.StmtMacro({ mac: new Ast.Macro({ path: path("println"), delimiter: "paren", tokens: '"{}", count' }) }),
  new Ast.StmtMacro({ mac: new Ast.Macro({ path: path("thread_local"), delimiter: "brace", tokens: "" }) }),
  new Ast.StmtExpr({
    expr: new Ast.ExprAssign({ left: variable("count"), right: int(1n) }),
    semi: true,
    trivia: new Trivia.Trivia({ leading: [new Trivia.LineComment({ text: "reset" })], trailing: [] })
  }),
  tail(
    matchOn(
      firstExprPath,
      arm(
        new Ast.PatLit({
          lit: new Ast.NegativeLit({ lit: new Ast.LitInt({ value: new Literal.IntegerLiteral({ value: 1n }) }) })
        }),
        str("minus one")
      ),
      arm(bind("n"), str("big"), bin(variable("n"), ">", int(100n))),
      arm(new Ast.PatWild(), blockExpr(semi(call(variable("other"))))),
      arm(new Ast.PatWild(), bin(blockExpr(), "+", int(1n)))
    )
  )
)

describe("Printer.expr", () => {
  it.each(examples)("prints %s", (_, node, expected) => {
    expect(print(node)).toBe(expected)
  })

  it("breaks long expressions", (ctx) => {
    const long = call(
      variable("compute"),
      bin(bin(variable("first_value"), "*", variable("second_value")), "+", variable("third_value")),
      str("a fairly long label")
    )
    ctx.expect(print(long, 40)).toMatchInlineSnapshot(`
      "compute(
        first_value * second_value +
          third_value,
        "a fairly long label",
      )"
    `)
  })
})

describe("Printer.block", () => {
  it("prints statements", (ctx) => {
    ctx.expect(printBlock(statements)).toMatchInlineSnapshot(`
      "{
        let mut count = 0;
        let name: String;
        let Some(v) = x else {
          return;
        };
        let Some(p) = (Point {}) else {
          return;
        };
        let both = (x && y) else {
          return;
        };
        (match x {}) - 1;
        ({
          x
        }).clone();
        if x {}
        tick();
        println!("{}", count);
        thread_local! {}
        // reset
        count = 1;
        match x {
          -1 => "minus one",
          n if n > 100 => "big",
          _ => {
            other();
          }
          _ => ({}) + 1,
        }
      }"
    `)
  })

  it("adds the semicolons non-final expression statements need", () => {
    expect(printBlock(block(tail(call(variable("a"))), tail(ifThen(firstExprPath)), tail(call(variable("b")))))).toBe(
      "{\n  a();\n  if x {}\n  b()\n}"
    )
  })
})

const tuplePat = (...elems: ReadonlyArray<Ast.Pat>) => new Ast.PatTuple({ elems })
const negative = (value: bigint) =>
  new Ast.NegativeLit({ lit: new Ast.LitInt({ value: new Literal.IntegerLiteral({ value }) }) })
const intLit = (value: bigint) => new Ast.LitInt({ value: new Literal.IntegerLiteral({ value }) })

const patterns: ReadonlyArray<readonly [Ast.Pat, string]> = [
  [bind("x", { byRef: true, mutable: true }), "ref mut x"],
  [
    new Ast.PatIdent({
      ident: id("n"),
      subpat: new Ast.PatRange({ start: intLit(1n), end: intLit(9n), inclusive: true })
    }),
    "n @ (1..=9)"
  ],
  [
    new Ast.PatIdent({
      ident: id("n"),
      subpat: new Ast.PatOr({ cases: [new Ast.PatLit({ lit: intLit(1n) }), new Ast.PatLit({ lit: intLit(2n) })] })
    }),
    "n @ (1 | 2)"
  ],
  [
    new Ast.PatReference({
      mutable: false,
      pat: new Ast.PatRange({ start: intLit(0n), end: intLit(5n), inclusive: true })
    }),
    "&(0..=5)"
  ],
  [new Ast.PatReference({ mutable: true, pat: bind("v") }), "&mut v"],
  [new Ast.PatRange({ start: negative(5n), end: intLit(5n) }), "-5..5"],
  [new Ast.PatRange({ start: intLit(5n) }), "5.."],
  [new Ast.PatRange({ end: intLit(5n), inclusive: true }), "..=5"],
  [
    new Ast.PatRange({
      start: new Ast.LitChar({ value: new Literal.CharLiteral({ value: "a" }) }),
      end: new Ast.LitChar({ value: new Literal.CharLiteral({ value: "z" }) }),
      inclusive: true
    }),
    "'a'..='z'"
  ],
  [new Ast.PatRange({ start: path("i32", "MIN"), end: intLit(0n) }), "i32::MIN..0"],
  [new Ast.PatSlice({ elems: [bind("first"), new Ast.PatRest(), bind("last")] }), "[first, .., last]"],
  [tuplePat(), "()"],
  [tuplePat(bind("a")), "(a,)"],
  [tuplePat(new Ast.PatRest()), "(..)"],
  [
    new Ast.PatStruct({
      path: path("Point"),
      fields: [
        new Ast.FieldPat({ member: id("x"), pat: bind("x", { byRef: true }) }),
        new Ast.FieldPat({ member: id("y"), pat: new Ast.PatLit({ lit: intLit(0n) }) })
      ],
      rest: true
    }),
    "Point { ref x, y: 0, .. }"
  ],
  [
    new Ast.PatStruct({ path: path("Pair"), fields: [new Ast.FieldPat({ member: 0, pat: bind("a") })] }),
    "Pair { 0: a }"
  ],
  [new Ast.PatStruct({ path: path("Unit"), fields: [] }), "Unit {}"],
  [new Ast.PatTupleStruct({ path: path("Ordering", "Less"), elems: [] }), "Ordering::Less()"],
  [
    new Ast.PatPath({
      path: path(seg("Option", new Ast.AngleBracketedGenericArguments({ args: [ty("u8")] })), "None")
    }),
    "Option::<u8>::None"
  ],
  [new Ast.PatMacro({ mac: new Ast.Macro({ path: path("pat"), delimiter: "paren", tokens: "" }) }), "pat!()"],
  [new Ast.PatOr({ cases: [new Ast.PatWild(), some(new Ast.PatWild())] }), "_ | Some(_)"]
]

describe("Printer.pat", () => {
  it.each(patterns)("prints %s", (node, expected) => {
    expect(Printer.print(RustPrinter.pat(node))).toBe(expected)
  })
})

describeRust("expression syntax", () => {
  it("prints expressions, statements and patterns rustc parses", async () => {
    const exprs = Array.map(examples, ([, node], index) => `fn e${index}() { let _ = ${print(node)}; }`)
    const pats = Array.map(
      patterns,
      ([node], index) => `fn p${index}() { match x { ${Printer.print(RustPrinter.pat(node))} => {} } }`
    )
    const source = [...exprs, ...pats, `fn s() ${printBlock(statements)}`, `fn n() ${printBlock(statements, 30)}`].join(
      "\n"
    )
    expect(await parseErrors(source)).toEqual(Option.none())
  })
})
