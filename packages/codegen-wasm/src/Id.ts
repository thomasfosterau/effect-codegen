/**
 * Symbolic identifiers (`$name`) and the indices that refer to module items,
 * locals and labels either by identifier or by number.
 *
 * @since 0.0.0
 */
import * as Identifier from "@thomasfosterau/effect-codegen/Identifier"
import * as HashSet from "effect/HashSet"
import type * as Result from "effect/Result"
import * as Schema from "effect/Schema"

/**
 * The characters a WAT identifier may contain after its `$`: printable ASCII
 * other than space, quotes, parentheses, `,`, `;`, `[`, `]`, `{` and `}`.
 * Keywords aren't reserved, since the `$` sets identifiers apart.
 *
 * @since 0.0.0
 * @category rules
 */
export const rules: Identifier.Rules = {
  language: "WebAssembly text",
  start: /^[0-9A-Za-z!#$%&'*+\-./:<=>?@\\^_`|~]$/,
  continue: /^[0-9A-Za-z!#$%&'*+\-./:<=>?@\\^_`|~]$/,
  reserved: HashSet.empty(),
  escape: Identifier.noEscape
}

/**
 * Makes an identifier from a name without its `$`, which the printer adds.
 *
 * @example
 * ```ts
 * import * as Id from "@thomasfosterau/effect-codegen-wasm/Id"
 *
 * Id.make("fac") // Success: prints as `$fac`
 * Id.make("a b") // Failure: InvalidIdentifier
 * ```
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (name: string): Result.Result<Identifier.Identifier, Identifier.InvalidIdentifier> =>
  Identifier.make(rules, name)

/**
 * An index written as a number, such as the `0` in `(call 0)`.
 *
 * @since 0.0.0
 * @category models
 */
export class NumericIndex extends Schema.TaggedClass<NumericIndex, { readonly NumericIndex: unique symbol }>()(
  "NumericIndex",
  {
    value: Schema.Int.check(Schema.isUint32())
  }
) {}

/**
 * A reference to a type, function, table, memory, global, element segment,
 * data segment, local or label: by identifier or by number.
 *
 * @since 0.0.0
 * @category models
 */
export const Index = Schema.Union([Identifier.Identifier, NumericIndex])

/**
 * @since 0.0.0
 * @category models
 */
export type Index = typeof Index.Type

/**
 * An index by number.
 *
 * @since 0.0.0
 * @category constructors
 */
export const index = (value: number): NumericIndex => new NumericIndex({ value })
