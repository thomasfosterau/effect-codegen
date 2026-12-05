// Linking: a module holding exactly what its entry points reach, each
// declaration once. And WGSL's memory layout of host-shareable types, so
// buffers can be written to match.
import * as CorePrinter from "@thomasfosterau/effect-codegen/Printer"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as R from "effect/Record"
import * as Declaration from "../../Declaration.ts"
import * as Printer from "../../Printer.ts"
import { type BindingInfo, BuilderError, type Decl, type EntryInfo, type WType, fail } from "./core.ts"
import type { Entry } from "./decl.ts"

/** A binding of a linked module, with the entry points that use it. */
export interface LinkedBinding extends BindingInfo {
  readonly entries: ReadonlyArray<string>
}

/** A linked module: its syntax, its bindings in slot order and its entry points. */
export interface Linked {
  readonly label: string
  readonly module: Declaration.Module
  readonly bindings: ReadonlyArray<LinkedBinding>
  readonly entries: ReadonlyArray<EntryInfo>
}

const slot = (b: BindingInfo) => b.group * 65536 + b.binding

const rank: Record<Decl["kind"], number> = { struct: 0, const: 1, override: 2, binding: 3, var: 4, fn: 5, entry: 6 }

type Placed = readonly [Decl, Declaration.Declaration]

// WGSL's module scope is order-free, so declarations print grouped by kind
// and bindings by slot; otherwise each follows what it refers to.
const byKind: Order.Order<Placed> = Order.combine(
  Order.mapInput(Order.Number, ([d]: Placed) => rank[d.kind]),
  Order.mapInput(Order.Number, ([d]: Placed) => (d.binding === undefined ? 0 : slot(d.binding)))
)

interface Linker {
  readonly label: string
  readonly placed: Array<Placed>
  readonly byName: MutableHashMap.MutableHashMap<string, Decl>
  readonly reach: MutableHashMap.MutableHashMap<Decl, ReadonlyArray<Decl>>
}

const linkError = (linker: Linker, reason: string) => new BuilderError({ where: linker.label, reason })

// Depth first, so a declaration is placed after everything it refers to.
const visit = (
  linker: Linker,
  decl: Decl,
  path: ReadonlyArray<Decl>
): Effect.Effect<ReadonlyArray<Decl>, BuilderError> =>
  Effect.gen(function* () {
    if (Arr.contains(path, decl)) {
      const cycle = Arr.map([...Arr.dropWhile(path, (d) => d !== decl), decl], (d) => d.name).join(" → ")
      return yield* linkError(linker, `recursion is not allowed: ${cycle}`)
    }
    const known = MutableHashMap.get(linker.reach, decl)
    if (Option.isSome(known)) {
      return known.value
    }
    if (Option.exists(MutableHashMap.get(linker.byName, decl.name), (other) => other !== decl)) {
      return yield* linkError(linker, `two declarations are named ${decl.name}`)
    }
    MutableHashMap.set(linker.byName, decl.name, decl)
    const built = yield* decl.build
    const inner = yield* Effect.forEach(
      Arr.filter(built.refs, (ref) => ref !== decl),
      (ref) => visit(linker, ref, [...path, decl]),
      { concurrency: 1 }
    )
    const reached = Arr.dedupe([decl, ...Arr.flatten(inner)])
    MutableHashMap.set(linker.reach, decl, reached)
    linker.placed.push([decl, built.declaration])
    return reached
  })

const clashingSlot = (bindings: ReadonlyArray<BindingInfo>) =>
  Arr.findFirst(Arr.zip(bindings, Arr.drop(bindings, 1)), ([a, b]) => slot(a) === slot(b))

/**
 * Links a module from its entry points. Fails on two declarations with one
 * name, two bindings in one slot, recursion, or a body that doesn't build.
 */
export const compile = (label: string, entries: ReadonlyArray<Entry>): Effect.Effect<Linked, BuilderError> =>
  Effect.gen(function* () {
    const linker: Linker = { label, placed: [], byName: MutableHashMap.empty(), reach: MutableHashMap.empty() }
    // Entries visit one at a time: they share the linker's state.
    const reached = yield* Effect.forEach(entries, (entry) => visit(linker, entry.decl, []), { concurrency: 1 })
    const usedBy = (decl: Decl) =>
      Arr.map(
        Arr.filter(Arr.zip(entries, reached), ([, decls]) => Arr.contains(decls, decl)),
        ([entry]) => entry.name
      )
    const bindings = Arr.sort(
      Arr.flatMap(linker.placed, ([d]) => (d.binding === undefined ? [] : [{ ...d.binding, entries: usedBy(d) }])),
      Order.mapInput(Order.Number, slot)
    )
    const clash = clashingSlot(bindings)
    if (Option.isSome(clash)) {
      const [b] = clash.value
      return yield* linkError(linker, `@group(${b.group}) @binding(${b.binding}) holds two bindings`)
    }
    return {
      label,
      module: new Declaration.Module({
        directives: [],
        declarations: Arr.map(Arr.sort(linker.placed, byKind), ([, declaration]) => declaration)
      }),
      bindings,
      entries: Arr.map(entries, ({ name, stage, workgroupSize }) => ({ name, stage, workgroupSize }))
    }
  })

/** A linked module as WGSL source. */
export const print = (linked: Linked): string =>
  CorePrinter.print(Printer.module(linked.module), { width: 100, indentWidth: 2, finalNewline: true })

// ---------------------------------------------------------------------------
// Memory layout
// ---------------------------------------------------------------------------

/** Where a structure member sits in memory. */
export interface MemberLayout {
  readonly name: string
  readonly offset: number
  readonly type: WType
}

/**
 * The size and alignment of a host-shareable type in bytes, by WGSL's
 * rules. A runtime-sized array has no size, only a stride; a structure
 * ending in one has none either.
 */
export interface Layout {
  readonly size: Option.Option<number>
  readonly align: number
  /** An array's element stride. */
  readonly stride?: number
  /** A structure's members. */
  readonly members?: ReadonlyArray<MemberLayout>
}

const roundUp = (k: number, n: number) => Math.ceil(n / k) * k

const sized = (size: number, align: number): Layout => ({ size: Option.some(size), align })

const arrayLayout = (element: WType, length: Option.Option<number>, wgsl: string): Layout => {
  const e = layout(element)
  return Option.match(e.size, {
    onNone: () => fail("layout", `${wgsl} holds a runtime-sized array`),
    onSome: (size) => {
      const stride = roundUp(e.align, size)
      return { size: Option.map(length, (n) => n * stride), align: e.align, stride }
    }
  })
}

const structLayout = (name: string, fields: Readonly<Record<string, WType>>): Layout => {
  const placed = Arr.reduce(
    R.toEntries(fields),
    { end: Option.some(0), align: 1, members: Arr.empty<MemberLayout>() },
    (acc, [member, type]) => {
      const l = layout(type)
      const end = Option.getOrElse(acc.end, () => fail("layout", `${name}: only the last member can be runtime-sized`))
      const offset = roundUp(l.align, end)
      return {
        end: Option.map(l.size, (size) => offset + size),
        align: Math.max(acc.align, l.align),
        members: Arr.append(acc.members, { name: member, offset, type })
      }
    }
  )
  return {
    size: Option.map(placed.end, (end) => roundUp(placed.align, end)),
    align: placed.align,
    members: placed.members
  }
}

/** WGSL's memory layout of `type`. Fails on `bool`, which no buffer can hold. */
export const layout = (type: WType): Layout =>
  Match.value(type).pipe(
    Match.discriminatorsExhaustive("kind")({
      scalar: (t) => (t.scalar === "bool" ? fail("layout", "bool is not host-shareable") : sized(4, 4)),
      atomic: () => sized(4, 4),
      vec: (t) =>
        t.scalar === "bool" ? fail("layout", `${t.wgsl} is not host-shareable`) : sized(4 * t.n, t.n === 2 ? 8 : 16),
      mat: (t) => sized(t.n * (t.n === 2 ? 8 : 16), t.n === 2 ? 8 : 16),
      array: (t) => arrayLayout(t.element, t.length, t.wgsl),
      struct: (t) => structLayout(t.name, t.fields)
    })
  )
