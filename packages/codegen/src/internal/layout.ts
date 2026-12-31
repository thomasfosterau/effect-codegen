// Prettier's fits-based layout over an explicit work stack, so document depth
// never reaches the call stack. Loops and mutation are deliberate here.
import * as Doc from "../Doc.ts"
import * as Array from "effect/Array"
import * as Option from "effect/Option"

/** @internal */
export interface Config {
  readonly width: number
  readonly indentWidth: number
  readonly useTabs: boolean
  readonly tabWidth: number
  readonly lineEnding: string
  readonly trimTrailingWhitespace: boolean
  readonly finalNewline: boolean
}

type Mode = "flat" | "break"

// Indentation is built from levels (`indent`) and alignments (`nest`,
// `align`). With tabs, alignments that a later level follows become tabs and
// trailing ones stay spaces, as in Prettier, so `settled` holds everything up
// to the last level and the pending fields the alignments after it. `value`
// is built only when a line breaks, so deep alignment stays linear.
class Indentation {
  readonly parent: Indentation | undefined
  readonly settled: string
  readonly settledWidth: number
  readonly pendingCount: number
  readonly pendingSpaces: number
  readonly width: number
  #value: string | undefined

  constructor(
    parent: Indentation | undefined,
    settled: string,
    settledWidth: number,
    pendingCount: number,
    pendingSpaces: number
  ) {
    this.parent = parent
    this.settled = settled
    this.settledWidth = settledWidth
    this.pendingCount = pendingCount
    this.pendingSpaces = pendingSpaces
    this.width = settledWidth + pendingSpaces
  }

  get value(): string {
    this.#value ??= this.settled + " ".repeat(this.pendingSpaces)
    return this.#value
  }
}

interface Command {
  readonly indentation: Indentation
  readonly mode: Mode
  readonly doc: Doc.Doc
}

type Handlers<R> = {
  readonly [K in Doc.Doc["_tag"]]: (doc: Extract<Doc.Doc, { readonly _tag: K }>, command: Command) => R
}

// SAFETY: `handlers[doc._tag]` is the handler for `doc`'s own variant.
const dispatch = <R>(handlers: Handlers<R>, doc: Doc.Doc, command: Command): R =>
  (handlers[doc._tag] as (doc: Doc.Doc, command: Command) => R)(doc, command)

const surrogate = /[\uD800-\uDBFF]/
const lineBreak = /\r?\n/
const trailingWhitespace = /[ \t]+$/

// Columns are code points, so an astral character counts once.
const stringWidth = (text: string): number => (surrogate.test(text) ? globalThis.Array.from(text).length : text.length)

const unindented = new Indentation(undefined, "", 0, 0, 0)

const alignBy = (indentation: Indentation, columns: number): Indentation =>
  columns === 0
    ? indentation
    : new Indentation(
        indentation,
        indentation.settled,
        indentation.settledWidth,
        indentation.pendingCount + 1,
        indentation.pendingSpaces + columns
      )

const dedentTo = (indentation: Indentation, target: number): Indentation => {
  let current = indentation
  while (current.width > target && current.parent !== undefined) current = current.parent
  return current.width < target ? alignBy(current, target - current.width) : current
}

const nestBy = (indentation: Indentation, columns: number): Indentation =>
  columns >= 0 ? alignBy(indentation, columns) : dedentTo(indentation, Math.max(0, indentation.width + columns))

// Whether each document contains a forced break: a hard line, a break
// parent, a literal line break in text, or a group that must break. Docs are
// immutable, so the answers are shared between prints.
const breaks = new WeakMap<Doc.Doc, boolean>()

const children: Handlers<ReadonlyArray<Doc.Doc>> = {
  Empty: () => [],
  Text: () => [],
  Line: () => [],
  HardLine: () => [],
  BreakParent: () => [],
  Concat: (doc) => doc.docs,
  Indent: (doc) => [doc.doc],
  Nest: (doc) => [doc.doc],
  Align: (doc) => [doc.doc],
  Group: (doc) => [doc.doc],
  LineSuffix: (doc) => [doc.doc],
  IfBreak: (doc) => [doc.broken, doc.flat]
}

const forcesBreak: Handlers<boolean> = {
  Empty: () => false,
  Text: (doc) => lineBreak.test(doc.text),
  Line: () => false,
  HardLine: () => true,
  BreakParent: () => true,
  Concat: () => false,
  Indent: () => false,
  Nest: () => false,
  Align: () => false,
  Group: (doc) => doc.shouldBreak,
  LineSuffix: () => false,
  IfBreak: () => false
}

// Handlers that ignore their command share this one.
const unused: Command = { indentation: unindented, mode: "break", doc: Doc.empty }

// Settles `doc` once its children are settled; until then, revisits it after them.
const visit = (doc: Doc.Doc, stack: Array<Doc.Doc>): void => {
  const kids = dispatch(children, doc, unused)
  const pending = kids.filter((kid) => !breaks.has(kid))
  if (Array.isArrayNonEmpty(pending)) {
    stack.push(doc)
    for (const kid of pending) stack.push(kid)
    return
  }
  breaks.set(doc, dispatch(forcesBreak, doc, unused) || kids.some((kid) => breaks.get(kid) === true))
}

const propagateBreaks = (start: Doc.Doc): void => {
  const stack: Array<Doc.Doc> = [start]
  while (true) {
    const next = stack.pop()
    if (next === undefined) return
    if (!breaks.has(next)) visit(next, stack)
  }
}

/** @internal */
export const layout = (document: Doc.Doc, config: Config): string => {
  propagateBreaks(document)
  const indentUnit = " ".repeat(config.indentWidth)

  const indentBy = (indentation: Indentation): Indentation =>
    config.useTabs
      ? new Indentation(
          indentation,
          indentation.settled + "\t".repeat(indentation.pendingCount + 1),
          indentation.settledWidth + (indentation.pendingCount + 1) * config.tabWidth,
          0,
          0
        )
      : new Indentation(indentation, indentation.value + indentUnit, indentation.width + config.indentWidth, 0, 0)
  const lines: Array<string> = []
  let current = ""
  let column = 0
  let shouldRemeasure = false
  let lineSuffixes: Array<Command> = []
  const groupModes = new Map<Doc.GroupId, Mode>()
  const commands: Array<Command> = [{ indentation: unindented, mode: "break", doc: document }]

  const groupMode = (id: Option.Option<Doc.GroupId>, mode: Mode): Mode =>
    Option.match(id, { onNone: () => mode, onSome: (named) => groupModes.get(named) ?? "flat" })

  const endLine = (line: string): void => {
    lines.push(config.trimTrailingWhitespace ? line.replace(trailingWhitespace, "") : line)
  }

  // `fits` reuses one stack and counter across calls.
  const measure: Array<Command> = []
  let remaining = 0

  const push = (mode: Mode, doc: Doc.Doc): false => {
    measure.push({ indentation: unindented, mode, doc })
    return false
  }

  // Returns true once the rest of the line is known to fit.
  const fitsHandlers: Handlers<boolean> = {
    Empty: () => false,
    BreakParent: () => false,
    LineSuffix: () => false,
    Text: (doc) => {
      const [first = "", ...rest] = doc.text.split(lineBreak)
      remaining -= stringWidth(first)
      return Array.isArrayNonEmpty(rest) && remaining >= 0
    },
    Concat: (doc, command) => {
      for (let index = doc.docs.length - 1; index >= 0; index--) push(command.mode, doc.docs[index])
      return false
    },
    Indent: (doc, command) => push(command.mode, doc.doc),
    Nest: (doc, command) => push(command.mode, doc.doc),
    Align: (doc, command) => push(command.mode, doc.doc),
    Group: (doc, command) => push(breaks.get(doc) === true ? "break" : command.mode, doc.doc),
    IfBreak: (doc, command) =>
      push(command.mode, groupMode(doc.groupId, command.mode) === "break" ? doc.broken : doc.flat),
    Line: (doc, command) => {
      if (command.mode === "break") return true
      if (!doc.soft) remaining -= 1
      return false
    },
    HardLine: () => true
  }

  const fits = (next: Command): boolean => {
    if (config.width === Number.POSITIVE_INFINITY) return true
    remaining = config.width - column
    measure.length = 0
    measure.push(next)
    let rest = commands.length
    while (remaining >= 0) {
      const command = measure.pop()
      if (command === undefined) {
        if (rest === 0) return true
        rest -= 1
        measure.push(commands[rest])
        continue
      }
      if (dispatch(fitsHandlers, command.doc, command)) return true
    }
    return false
  }

  const breakLine = (command: Command): void => {
    if (Array.isArrayNonEmpty(lineSuffixes)) {
      commands.push(command)
      for (let index = lineSuffixes.length - 1; index >= 0; index--) commands.push(lineSuffixes[index])
      lineSuffixes = []
      return
    }
    endLine(current)
    current = command.indentation.value
    column = command.indentation.width
  }

  const printHandlers: Handlers<void> = {
    Empty: () => {},
    BreakParent: () => {},
    Text: (doc, command) => {
      const [first = "", ...rest] = doc.text.split(lineBreak)
      current += first
      column += stringWidth(first)
      // Literal line breaks keep the text as written: no indentation, no trimming.
      for (const line of rest) {
        lines.push(current)
        current = line
        column = stringWidth(line)
      }
      if (Array.isArrayNonEmpty(rest) && command.mode === "flat") shouldRemeasure = true
    },
    Concat: (doc, command) => {
      for (let index = doc.docs.length - 1; index >= 0; index--) {
        commands.push({ indentation: command.indentation, mode: command.mode, doc: doc.docs[index] })
      }
    },
    Indent: (doc, command) => {
      commands.push({ indentation: indentBy(command.indentation), mode: command.mode, doc: doc.doc })
    },
    Nest: (doc, command) => {
      commands.push({ indentation: nestBy(command.indentation, doc.width), mode: command.mode, doc: doc.doc })
    },
    Align: (doc, command) => {
      const indentation = command.indentation
      const aligned =
        column >= indentation.width ? alignBy(indentation, column - indentation.width) : dedentTo(indentation, column)
      commands.push({ indentation: aligned, mode: command.mode, doc: doc.doc })
    },
    Group: (doc, command) => {
      const broken = breaks.get(doc) === true
      let mode: Mode
      if (command.mode === "flat" && !shouldRemeasure) {
        mode = broken ? "break" : "flat"
      } else {
        shouldRemeasure = false
        mode = !broken && fits({ indentation: command.indentation, mode: "flat", doc: doc.doc }) ? "flat" : "break"
      }
      commands.push({ indentation: command.indentation, mode, doc: doc.doc })
      if (Option.isSome(doc.id)) groupModes.set(doc.id.value, mode)
    },
    IfBreak: (doc, command) => {
      const chosen = groupMode(doc.groupId, command.mode) === "break" ? doc.broken : doc.flat
      commands.push({ indentation: command.indentation, mode: command.mode, doc: chosen })
    },
    LineSuffix: (doc, command) => {
      lineSuffixes.push({ indentation: command.indentation, mode: command.mode, doc: doc.doc })
    },
    Line: (doc, command) => {
      if (command.mode === "break") {
        breakLine(command)
        return
      }
      if (!doc.soft) {
        current += " "
        column += 1
      }
    },
    HardLine: (_, command) => {
      if (command.mode === "flat") shouldRemeasure = true
      breakLine(command)
    }
  }

  while (true) {
    const command = commands.pop()
    if (command === undefined) {
      if (Array.isArrayEmpty(lineSuffixes)) break
      for (let index = lineSuffixes.length - 1; index >= 0; index--) commands.push(lineSuffixes[index])
      lineSuffixes = []
      continue
    }
    dispatch(printHandlers, command.doc, command)
  }
  endLine(current)

  const output = lines.join(config.lineEnding)
  return config.finalNewline && output !== "" && !output.endsWith("\n") ? output + config.lineEnding : output
}
