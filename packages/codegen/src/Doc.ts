/**
 * A language-agnostic document algebra for pretty-printing, in the style of
 * Wadler's "prettier printer" and Prettier's doc builders. A `Doc` describes
 * text and the places it may break; a printer chooses the layout.
 *
 * @since 0.0.0
 */
import * as Array from "effect/Array"
import * as Equal from "effect/Equal"
import { dual } from "effect/Function"
import * as Option from "effect/Option"
import * as Pipeable from "effect/Pipeable"
import * as Predicate from "effect/Predicate"

const TypeId = "~@thomasfosterau/effect-codegen/Doc"

/**
 * A document: text plus the places a printer may break it across lines.
 * Docs are immutable plain data, so `Equal.equals` and `Hash.hash` compare
 * them structurally.
 *
 * @since 0.0.0
 * @category models
 */
export type Doc =
  | Empty
  | Text
  | Line
  | HardLine
  | Concat
  | Indent
  | Nest
  | Align
  | Group
  | IfBreak
  | LineSuffix
  | BreakParent

/**
 * The members every `Doc` variant shares.
 *
 * @since 0.0.0
 * @category models
 */
export interface Proto extends Pipeable.Pipeable {
  readonly [TypeId]: typeof TypeId
}

/**
 * The document with no content; the identity of {@link concat}.
 *
 * @since 0.0.0
 * @category models
 */
export interface Empty extends Proto {
  readonly _tag: "Empty"
}

/**
 * Literal text, printed as is. It never contains a line break.
 *
 * @since 0.0.0
 * @category models
 */
export interface Text extends Proto {
  readonly _tag: "Text"
  readonly text: string
}

/**
 * A line break that collapses when its group fits on one line: to a space,
 * or to nothing when `soft`.
 *
 * @since 0.0.0
 * @category models
 */
export interface Line extends Proto {
  readonly _tag: "Line"
  readonly soft: boolean
}

/**
 * A line break that is always taken, and breaks every enclosing group.
 *
 * @since 0.0.0
 * @category models
 */
export interface HardLine extends Proto {
  readonly _tag: "HardLine"
}

/**
 * Documents printed one after another.
 *
 * @since 0.0.0
 * @category models
 */
export interface Concat extends Proto {
  readonly _tag: "Concat"
  readonly docs: ReadonlyArray<Doc>
}

/**
 * Indents the lines a document breaks onto by one level, whose width the
 * printer chooses.
 *
 * @since 0.0.0
 * @category models
 */
export interface Indent extends Proto {
  readonly _tag: "Indent"
  readonly doc: Doc
}

/**
 * Indents the lines a document breaks onto by a fixed number of columns.
 *
 * @since 0.0.0
 * @category models
 */
export interface Nest extends Proto {
  readonly _tag: "Nest"
  readonly width: number
  readonly doc: Doc
}

/**
 * Indents the lines a document breaks onto to the column where it starts.
 *
 * @since 0.0.0
 * @category models
 */
export interface Align extends Proto {
  readonly _tag: "Align"
  readonly doc: Doc
}

/**
 * A unit of layout: the printer prints a group flat if it fits in the
 * remaining width, and otherwise breaks its lines.
 *
 * @since 0.0.0
 * @category models
 */
export interface Group extends Proto {
  readonly _tag: "Group"
  readonly doc: Doc
  readonly shouldBreak: boolean
  readonly id: Option.Option<GroupId>
}

/**
 * Chooses between two documents by whether a group broke: the enclosing
 * group, or the one named by `groupId`.
 *
 * @since 0.0.0
 * @category models
 */
export interface IfBreak extends Proto {
  readonly _tag: "IfBreak"
  readonly broken: Doc
  readonly flat: Doc
  readonly groupId: Option.Option<GroupId>
}

/**
 * Content deferred to the end of the current line, such as a trailing
 * comment.
 *
 * @since 0.0.0
 * @category models
 */
export interface LineSuffix extends Proto {
  readonly _tag: "LineSuffix"
  readonly doc: Doc
}

/**
 * Forces every enclosing group to break, without printing anything.
 *
 * @since 0.0.0
 * @category models
 */
export interface BreakParent extends Proto {
  readonly _tag: "BreakParent"
}

/**
 * Names a {@link group} so that an {@link ifBreak} elsewhere can depend on
 * whether it broke. Each call to {@link groupId} returns a distinct id.
 *
 * @since 0.0.0
 * @category models
 */
export type GroupId = symbol

// Variant fields are own properties and the prototype adds only `pipe` and the
// type id, so Effect's default structural `Equal` and `Hash` apply.
const DocProto = {
  [TypeId]: TypeId,
  ...Pipeable.Prototype
}

const make = <A extends Doc>(props: Omit<A, keyof Proto>): A => Object.assign(Object.create(DocProto), props)

/**
 * Whether a value is a `Doc`.
 *
 * @since 0.0.0
 * @category guards
 */
export const isDoc = (input: unknown): input is Doc => Predicate.hasProperty(input, TypeId)

const isEmpty = Predicate.isTagged("Empty")
const isConcat = Predicate.isTagged("Concat")
const isNest = Predicate.isTagged("Nest")

/**
 * The document with no content. Combinators drop it, so `concat(doc, empty)`
 * equals `doc`.
 *
 * @since 0.0.0
 * @category constructors
 */
export const empty: Doc = make<Empty>({ _tag: "Empty" })

/**
 * Literal text. It must not contain a line break, since the printer measures
 * it as one line; join lines with {@link hardline} instead. `text("")` is
 * {@link empty}.
 *
 * @since 0.0.0
 * @category constructors
 */
export const text = (value: string): Doc => (value === "" ? empty : make<Text>({ _tag: "Text", text: value }))

/**
 * A line break, printed as a space when its group fits on one line.
 *
 * @since 0.0.0
 * @category constructors
 */
export const line: Doc = make<Line>({ _tag: "Line", soft: false })

/**
 * A line break, printed as nothing when its group fits on one line.
 *
 * @since 0.0.0
 * @category constructors
 */
export const softline: Doc = make<Line>({ _tag: "Line", soft: true })

/**
 * A line break that is always taken; it also breaks every enclosing group.
 *
 * @since 0.0.0
 * @category constructors
 */
export const hardline: Doc = make<HardLine>({ _tag: "HardLine" })

/**
 * Forces every enclosing group to break without printing anything, for
 * content such as a line comment that cannot share its line.
 *
 * @since 0.0.0
 * @category constructors
 */
export const breakParent: Doc = make<BreakParent>({ _tag: "BreakParent" })

// Takes an array rather than spread arguments, which overflow the call stack
// for long lists.
const concatAll = (docs: ReadonlyArray<Doc>): Doc =>
  Array.match(
    Array.flatMap(docs, (doc): ReadonlyArray<Doc> => (isConcat(doc) ? doc.docs : isEmpty(doc) ? [] : [doc])),
    {
      onEmpty: () => empty,
      onNonEmpty: (flat) => (flat.length === 1 ? flat[0] : make<Concat>({ _tag: "Concat", docs: flat }))
    }
  )

/**
 * Prints documents one after another. Nested concatenations are flattened
 * and empty documents dropped, so concatenation is associative with
 * {@link empty} as its identity, structurally as well as when printed.
 *
 * @since 0.0.0
 * @category combinators
 */
export const concat = (...docs: ReadonlyArray<Doc>): Doc => concatAll(docs)

/**
 * Prints `that` after `self`.
 *
 * @since 0.0.0
 * @category combinators
 */
export const append: {
  (that: Doc): (self: Doc) => Doc
  (self: Doc, that: Doc): Doc
} = dual(2, (self: Doc, that: Doc): Doc => concat(self, that))

/**
 * Prints `that` before `self`.
 *
 * @since 0.0.0
 * @category combinators
 */
export const prepend: {
  (that: Doc): (self: Doc) => Doc
  (self: Doc, that: Doc): Doc
} = dual(2, (self: Doc, that: Doc): Doc => concat(that, self))

/**
 * Indents the lines a document breaks onto by one level. The printer sets a
 * level's width, so a language's indentation style lives in one place.
 *
 * @since 0.0.0
 * @category combinators
 */
export const indent = (self: Doc): Doc => (isEmpty(self) ? empty : make<Indent>({ _tag: "Indent", doc: self }))

/**
 * Indents the lines a document breaks onto by `width` columns, relative to
 * the enclosing indentation; a negative width dedents. Nested nests add up,
 * and `nest(doc, 0)` is `doc`.
 *
 * @since 0.0.0
 * @category combinators
 */
export const nest: {
  (width: number): (self: Doc) => Doc
  (self: Doc, width: number): Doc
} = dual(2, (self: Doc, width: number): Doc => {
  if (isNest(self)) return nest(self.doc, self.width + width)
  if (width === 0 || isEmpty(self)) return self
  return make<Nest>({ _tag: "Nest", width, doc: self })
})

/**
 * Indents the lines a document breaks onto to the column where the document
 * starts, as when lining arguments up under an opening parenthesis.
 *
 * @since 0.0.0
 * @category combinators
 */
export const align = (self: Doc): Doc => (isEmpty(self) ? empty : make<Align>({ _tag: "Align", doc: self }))

/**
 * Options for {@link group}.
 *
 * @since 0.0.0
 * @category models
 */
export interface GroupOptions {
  /** Break the group even if it fits. */
  readonly shouldBreak?: boolean
  /** Lets {@link ifBreak} elsewhere depend on whether this group broke. */
  readonly id?: GroupId
}

/**
 * Marks a document as a unit of layout: printed flat when it fits in the
 * remaining width, otherwise with its lines broken. Groups nest, and an outer
 * group breaks before an inner one.
 *
 * @since 0.0.0
 * @category combinators
 */
export const group: {
  (options?: GroupOptions): (self: Doc) => Doc
  (self: Doc, options?: GroupOptions): Doc
} = dual(
  (args) => isDoc(args[0]),
  (self: Doc, options?: GroupOptions): Doc =>
    make<Group>({
      _tag: "Group",
      doc: self,
      shouldBreak: options?.shouldBreak ?? false,
      id: Option.fromUndefinedOr(options?.id)
    })
)

/**
 * Creates a new {@link GroupId}. The description only aids debugging: ids
 * with the same description are still distinct.
 *
 * @since 0.0.0
 * @category constructors
 */
export const groupId = (description: string): GroupId => Symbol(description)

/**
 * Options for {@link ifBreak}.
 *
 * @since 0.0.0
 * @category models
 */
export interface IfBreakOptions {
  /** Test this group instead of the enclosing one. */
  readonly groupId?: GroupId
}

/**
 * Prints `broken` if the enclosing group (or the one named by `groupId`)
 * broke, and `flat` otherwise, as for a trailing comma that appears only when
 * a list spans lines. With equal alternatives it is just that document.
 *
 * @since 0.0.0
 * @category constructors
 */
export const ifBreak = (broken: Doc, flat: Doc = empty, options?: IfBreakOptions): Doc => {
  const target = Option.fromUndefinedOr(options?.groupId)
  if (Option.isNone(target) && Equal.equals(broken, flat)) return broken
  return make<IfBreak>({ _tag: "IfBreak", broken, flat, groupId: target })
}

/**
 * Defers a document to the end of the current line, before the next line
 * break, as for a trailing comment after a list element and its comma.
 *
 * @since 0.0.0
 * @category combinators
 */
export const lineSuffix = (self: Doc): Doc =>
  isEmpty(self) ? empty : make<LineSuffix>({ _tag: "LineSuffix", doc: self })

/**
 * Concatenates documents with `separator` between adjacent ones. For the
 * list itself, use `Array.intersperse` from `effect/Array`.
 *
 * @since 0.0.0
 * @category combinators
 */
export const join: {
  (separator: Doc): (self: Iterable<Doc>) => Doc
  (self: Iterable<Doc>, separator: Doc): Doc
} = dual(2, (self: Iterable<Doc>, separator: Doc): Doc => concatAll(Array.intersperse(self, separator)))

/**
 * Prints `left` before and `right` after a document, with no layout of its
 * own.
 *
 * @since 0.0.0
 * @category combinators
 */
export const surround: {
  (left: Doc, right: Doc): (self: Doc) => Doc
  (self: Doc, left: Doc, right: Doc): Doc
} = dual(3, (self: Doc, left: Doc, right: Doc): Doc => concat(left, self, right))

/**
 * Wraps a document in brackets as a group: on one line when it fits,
 * otherwise with the content indented on its own lines and the closing
 * bracket on a line of its own. Empty content prints as just the brackets.
 *
 * @since 0.0.0
 * @category combinators
 */
export const enclose: {
  (open: Doc, close: Doc): (self: Doc) => Doc
  (self: Doc, open: Doc, close: Doc): Doc
} = dual(3, (self: Doc, open: Doc, close: Doc): Doc =>
  isEmpty(self) ? concat(open, close) : group(concat(open, indent(concat(softline, self)), softline, close))
)
