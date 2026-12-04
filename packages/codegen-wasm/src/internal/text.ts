import * as Literal from "@thomasfosterau/effect-codegen/Literal"
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Arr from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Match from "effect/Match"
import * as Option from "effect/Option"

const escaper: Literal.Escaper = {
  quote: '"',
  escapes: HashMap.make(['"', '\\"'], ["\\", "\\\\"], ["\t", "\\t"], ["\n", "\\n"], ["\r", "\\r"]),
  unicode: Literal.bracedUnicode("\\u{", "}"),
  isPrintable: Literal.isPrintable
}

export const string = (value: string): string => Literal.quote(escaper, value)

const byte = (b: number): string =>
  b >= 0x20 && b < 0x7f && b !== 0x22 && b !== 0x5c ? String.fromCharCode(b) : `\\${b.toString(16).padStart(2, "0")}`

export const bytes = (value: Uint8Array): string => `"${Arr.map(Arr.fromIterable(value), byte).join("")}"`

export const float = (value: number): string =>
  Number.isNaN(value) ? "nan" : Number.isFinite(value) ? Literal.floatText(value) : value > 0 ? "inf" : "-inf"

// Block comments nest, so `(; … ;)` holds the text only if its own delimiters balance.
const isBalanced = (text: string): boolean => {
  const depth = Arr.reduce(Arr.fromIterable(text.matchAll(/\(;|;\)/g)), Option.some(0), (acc, [token]) =>
    Option.filter(
      Option.map(acc, (d) => (token === "(;" ? d + 1 : d - 1)),
      (d) => d >= 0
    )
  )
  return Option.contains(depth, 0)
}

const lineComments = (comment: Trivia.Comment): ReadonlyArray<string> =>
  Arr.map(Trivia.lines(comment), (line) => (line === "" ? ";;" : `;; ${line}`))

// WAT has no doc comments, so they print as line comments.
export const comment = (self: Trivia.Comment): ReadonlyArray<string> =>
  Match.valueTags(self, {
    LineComment: lineComments,
    DocComment: lineComments,
    BlockComment: (block) => (isBalanced(block.text) ? [`(; ${block.text} ;)`] : lineComments(block))
  })
