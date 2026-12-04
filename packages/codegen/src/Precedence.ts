/**
 * Operator precedence and associativity, and the one decision printers need
 * from them: whether a child expression must be parenthesised.
 *
 * @since 0.0.0
 */

/**
 * How operators of equal precedence group: `a - b - c` is `(a - b) - c` for a
 * `left` operator, `a = b = c` is `a = (b = c)` for a `right` one, and `none`
 * forbids chaining without parentheses (Rust's `a == b == c`).
 *
 * @since 0.0.0
 * @category models
 */
export type Associativity = "left" | "right" | "none"

/**
 * An operator's binding strength. Higher `precedence` binds tighter; only the
 * order of the numbers within one language's table matters.
 *
 * @since 0.0.0
 * @category models
 */
export interface Operator {
  readonly precedence: number
  readonly associativity: Associativity
}

/**
 * Which side of its parent operator a child sits on. A prefix operator's
 * operand is on its `right`; a postfix operator's is on its `left`.
 *
 * @since 0.0.0
 * @category models
 */
export type Side = "left" | "right"

/**
 * Builds an {@link Operator}.
 *
 * @since 0.0.0
 * @category constructors
 */
export const make = (precedence: number, associativity: Associativity): Operator => ({ precedence, associativity })

/**
 * Whether `child`, printed on `side` of `parent`, needs parentheses to keep
 * its grouping.
 *
 * A tighter child never does and a looser one always does. At equal
 * precedence a child may go unparenthesised only on the side its operators
 * group towards: the left of a left-associative pair, the right of a
 * right-associative pair. Non-associative operators, and equal-precedence
 * operators with different associativity, always get parentheses.
 *
 * @example
 * ```ts
 * import * as Precedence from "@thomasfosterau/effect-codegen/Precedence"
 *
 * const sub = Precedence.make(10, "left")
 * Precedence.needsParens(sub, sub, "left") // false: a - b - c
 * Precedence.needsParens(sub, sub, "right") // true: a - (b - c)
 * ```
 *
 * @since 0.0.0
 * @category predicates
 */
export const needsParens = (parent: Operator, child: Operator, side: Side): boolean => {
  if (child.precedence !== parent.precedence) {
    return child.precedence < parent.precedence
  }
  return child.associativity !== parent.associativity || child.associativity !== side
}
