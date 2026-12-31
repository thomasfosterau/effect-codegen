// Shorthands for building test trees.
import { assert } from "@effect/vitest"
import * as Doc from "@thomasfosterau/effect-codegen/Doc"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Ast from "@thomasfosterau/effect-codegen-swift/Ast"
import * as Identifier from "@thomasfosterau/effect-codegen-swift/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-swift/Printer"
import * as Array from "effect/Array"
import * as Result from "effect/Result"

export const id = (name: string) =>
  Result.match(Identifier.make(name), { onSuccess: (made) => made, onFailure: (error) => assert.fail(error.message) })

export const ref = (name: string) => Ast.reference(id(name))

export const named = (name: string, ...args: ReadonlyArray<Ast.Type>) =>
  Array.isReadonlyArrayNonEmpty(args) ? Ast.typeNamed(id(name), args) : Ast.typeNamed(id(name))

export const printExpr = (node: Ast.Expr, width?: number) =>
  CorePrinter.print(Printer.expr(node), width === undefined ? {} : { width })

// `func name() { statements }`, so statements that only make sense in a
// function (return, guard) parse.
export const inFunction = (name: string, nodes: ReadonlyArray<Ast.Stmt>, width?: number) =>
  CorePrinter.print(
    Doc.concat(Doc.text(`func ${name}() throws `), Printer.codeBlock(nodes)),
    width === undefined ? {} : { width }
  )
