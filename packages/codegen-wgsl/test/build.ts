// Terse constructors for building WGSL trees in tests.
import { assert } from "@effect/vitest"
import * as Ast from "@thomasfosterau/effect-codegen-wgsl/Ast"
import type * as Declaration from "@thomasfosterau/effect-codegen-wgsl/Declaration"
import * as Identifier from "@thomasfosterau/effect-codegen-wgsl/Identifier"
import * as Printer from "@thomasfosterau/effect-codegen-wgsl/Printer"
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Result from "effect/Result"

export const id = (name: string) => Result.getOrElse(Identifier.make(name), (error) => assert.fail(error.message))

export const ident = (name: string) => new Ast.Ident({ name: id(name) })

export const int = (value: bigint, suffix?: "i" | "u") => {
  const literal = new Literal.IntegerLiteral({ value })
  return suffix === undefined ? new Ast.IntLiteral({ value: literal }) : new Ast.IntLiteral({ value: literal, suffix })
}

export const float = (value: number, suffix?: "f" | "h") => {
  const literal = new Literal.FloatLiteral({ value })
  return suffix === undefined
    ? new Ast.FloatLiteral({ value: literal })
    : new Ast.FloatLiteral({ value: literal, suffix })
}

export const bool = (value: boolean) => new Ast.BoolLiteral({ value: new Literal.BooleanLiteral({ value }) })

export const bin = (op: Ast.BinaryOperator, left: Ast.Expression, right: Ast.Expression) =>
  new Ast.Binary({ op, left, right })

export const un = (op: Ast.UnaryOperator, operand: Ast.Expression) => new Ast.Unary({ op, operand })

export const call = (name: string, ...args: ReadonlyArray<Ast.Expression>) => new Ast.Call({ callee: id(name), args })

export const scalar = (kind: Ast.ScalarKind) => new Ast.Scalar({ kind })

export const vec = (size: 2 | 3 | 4, component: Ast.ScalarKind) => new Ast.Vector({ size, component })

export const printType = (node: Ast.Type, width = 80) => CorePrinter.print(Printer.type(node), { width })

export const printExpression = (node: Ast.Expression, width = 80) =>
  CorePrinter.print(Printer.expression(node), { width })

export const printStatement = (node: Ast.Statement, width = 80) =>
  CorePrinter.print(Printer.statement(node), { width, indentWidth: 4 })

export const printDeclaration = (node: Declaration.Declaration, width = 80) =>
  CorePrinter.print(Printer.declaration(node), { width, indentWidth: 4 })

export const printModule = (node: Declaration.Module, width = 80) =>
  CorePrinter.print(Printer.module(node), { width, indentWidth: 4, finalNewline: true })
