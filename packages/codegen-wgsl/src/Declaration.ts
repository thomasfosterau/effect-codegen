/**
 * WGSL module scope: attributes, directives, declarations and the whole
 * module.
 *
 * @since 0.0.0
 */
import * as Trivia from "@thomasfosterau/effect-codegen/Trivia"
import * as Schema from "effect/Schema"
import * as Ast from "./Ast.ts"
import { WgslIdentifier } from "./Identifier.ts"

// ---------------------------------------------------------------------------
// Attributes
// ---------------------------------------------------------------------------

/**
 * The attributes that take one expression: `@align(16)`, `@binding(0)`,
 * `@blend_src(1)`, `@group(0)`, `@id(3)`, `@location(0)`, `@size(32)`.
 *
 * @since 0.0.0
 * @category attributes
 */
export const ValueAttributeName = Schema.Literals(["align", "binding", "blend_src", "group", "id", "location", "size"])

/**
 * @since 0.0.0
 * @category attributes
 */
export type ValueAttributeName = typeof ValueAttributeName.Type

/**
 * `@name(value)` for the attributes in {@link ValueAttributeName}.
 *
 * @since 0.0.0
 * @category attributes
 */
export class ValueAttribute extends Schema.TaggedClass<ValueAttribute, { readonly ValueAttribute: unique symbol }>()(
  "ValueAttribute",
  {
    name: ValueAttributeName,
    value: Ast.Expression
  }
) {}

/**
 * The attributes that take no arguments: the shader stages, `@invariant` and
 * `@must_use`.
 *
 * @since 0.0.0
 * @category attributes
 */
export const FlagAttributeName = Schema.Literals(["vertex", "fragment", "compute", "invariant", "must_use"])

/**
 * @since 0.0.0
 * @category attributes
 */
export type FlagAttributeName = typeof FlagAttributeName.Type

/**
 * `@vertex`, `@fragment`, `@compute`, `@invariant` or `@must_use`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class FlagAttribute extends Schema.TaggedClass<FlagAttribute, { readonly FlagAttribute: unique symbol }>()(
  "FlagAttribute",
  {
    name: FlagAttributeName
  }
) {}

/**
 * The built-in values an entry point can take or produce.
 *
 * @since 0.0.0
 * @category attributes
 */
export const BuiltinValue = Schema.Literals([
  "vertex_index",
  "instance_index",
  "clip_distances",
  "position",
  "front_facing",
  "frag_depth",
  "sample_index",
  "sample_mask",
  "local_invocation_id",
  "local_invocation_index",
  "global_invocation_id",
  "workgroup_id",
  "num_workgroups",
  "subgroup_invocation_id",
  "subgroup_size"
])

/**
 * @since 0.0.0
 * @category attributes
 */
export type BuiltinValue = typeof BuiltinValue.Type

/**
 * `@builtin(position)`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class Builtin extends Schema.TaggedClass<Builtin, { readonly Builtin: unique symbol }>()("Builtin", {
  value: BuiltinValue
}) {}

/**
 * `@interpolate(type)` or `@interpolate(type, sampling)`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class Interpolate extends Schema.TaggedClass<Interpolate, { readonly Interpolate: unique symbol }>()(
  "Interpolate",
  {
    type: Schema.Literals(["perspective", "linear", "flat"]),
    sampling: Schema.optionalKey(Schema.Literals(["center", "centroid", "sample", "first", "either"]))
  }
) {}

/**
 * `@workgroup_size(x)`, `@workgroup_size(x, y)` or `@workgroup_size(x, y, z)`.
 *
 * @since 0.0.0
 * @category attributes
 */
export class WorkgroupSize extends Schema.TaggedClass<WorkgroupSize, { readonly WorkgroupSize: unique symbol }>()(
  "WorkgroupSize",
  {
    x: Ast.Expression,
    y: Schema.optionalKey(Ast.Expression),
    z: Schema.optionalKey(Ast.Expression)
  }
) {}

/**
 * A diagnostic's severity.
 *
 * @since 0.0.0
 * @category attributes
 */
export const Severity = Schema.Literals(["error", "warning", "info", "off"])

/**
 * @since 0.0.0
 * @category attributes
 */
export type Severity = typeof Severity.Type

/**
 * `(severity, rule)` or `(severity, namespace.rule)`: what a diagnostic
 * directive or attribute sets.
 *
 * @since 0.0.0
 * @category attributes
 */
export class DiagnosticControl extends Schema.TaggedClass<
  DiagnosticControl,
  { readonly DiagnosticControl: unique symbol }
>()("DiagnosticControl", {
  severity: Severity,
  namespace: Schema.optionalKey(WgslIdentifier),
  rule: WgslIdentifier
}) {}

/**
 * `@diagnostic(severity, rule)`, on a function or a statement's block.
 *
 * @since 0.0.0
 * @category attributes
 */
export class DiagnosticAttribute extends Schema.TaggedClass<
  DiagnosticAttribute,
  { readonly DiagnosticAttribute: unique symbol }
>()("DiagnosticAttribute", {
  control: DiagnosticControl
}) {}

/**
 * Any attribute. WGSL's grammar accepts any attribute in any attribute
 * position; which attributes a declaration may carry is checked by the
 * compiler, not the syntax.
 *
 * @since 0.0.0
 * @category attributes
 */
export const Attribute = Schema.Union([
  ValueAttribute,
  FlagAttribute,
  Builtin,
  Interpolate,
  WorkgroupSize,
  DiagnosticAttribute
])

/**
 * @since 0.0.0
 * @category attributes
 */
export type Attribute = typeof Attribute.Type

const attributes = Schema.optionalKey(Schema.Array(Attribute))

// ---------------------------------------------------------------------------
// Directives
// ---------------------------------------------------------------------------

/**
 * `enable f16, clip_distances;`: turns on extensions.
 *
 * @since 0.0.0
 * @category directives
 */
export class Enable extends Schema.TaggedClass<Enable, { readonly Enable: unique symbol }>()("Enable", {
  extensions: Schema.NonEmptyArray(WgslIdentifier),
  ...Trivia.fields
}) {}

/**
 * `requires readonly_and_readwrite_storage_textures;`: states the language
 * features the module needs.
 *
 * @since 0.0.0
 * @category directives
 */
export class Requires extends Schema.TaggedClass<Requires, { readonly Requires: unique symbol }>()("Requires", {
  features: Schema.NonEmptyArray(WgslIdentifier),
  ...Trivia.fields
}) {}

/**
 * `diagnostic(off, derivative_uniformity);`: sets a diagnostic's severity for
 * the whole module.
 *
 * @since 0.0.0
 * @category directives
 */
export class Diagnostic extends Schema.TaggedClass<Diagnostic, { readonly Diagnostic: unique symbol }>()("Diagnostic", {
  control: DiagnosticControl,
  ...Trivia.fields
}) {}

/**
 * Any directive. Directives come before every declaration.
 *
 * @since 0.0.0
 * @category directives
 */
export const Directive = Schema.Union([Enable, Requires, Diagnostic])

/**
 * @since 0.0.0
 * @category directives
 */
export type Directive = typeof Directive.Type

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

/**
 * A structure member: `@location(0) color: vec4<f32>`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class StructMember extends Schema.TaggedClass<StructMember, { readonly StructMember: unique symbol }>()(
  "StructMember",
  {
    attributes,
    name: WgslIdentifier,
    type: Ast.Type,
    ...Trivia.fields
  }
) {}

/**
 * `struct Name { members }`. WGSL structures have at least one member.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Struct extends Schema.TaggedClass<Struct, { readonly Struct: unique symbol }>()("Struct", {
  name: WgslIdentifier,
  members: Schema.NonEmptyArray(StructMember),
  ...Trivia.fields
}) {}

/**
 * A function parameter: `@builtin(vertex_index) index: u32`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Param extends Schema.TaggedClass<Param, { readonly Param: unique symbol }>()("Param", {
  attributes,
  name: WgslIdentifier,
  type: Ast.Type
}) {}

/**
 * A function's return type, with its attributes: `-> @location(0) vec4<f32>`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class ReturnType extends Schema.TaggedClass<ReturnType, { readonly ReturnType: unique symbol }>()("ReturnType", {
  attributes,
  type: Ast.Type
}) {}

/**
 * `fn name(params) -> type { body }`. An entry point is a function with a
 * stage attribute (`@vertex`, `@fragment`, or `@compute` with
 * `@workgroup_size`).
 *
 * @since 0.0.0
 * @category declarations
 */
export class Fn extends Schema.TaggedClass<Fn, { readonly Fn: unique symbol }>()("Fn", {
  attributes,
  name: WgslIdentifier,
  params: Schema.Array(Param),
  returns: Schema.optionalKey(ReturnType),
  body: Schema.Array(Ast.Statement),
  ...Trivia.fields
}) {}

/**
 * `var<space, access> name: T = value;` at module scope. Resources (textures,
 * samplers) take no address space; only `storage` takes an access mode; a
 * variable needs a type, an initializer or both.
 *
 * @since 0.0.0
 * @category declarations
 */
export class GlobalVar extends Schema.TaggedClass<GlobalVar, { readonly GlobalVar: unique symbol }>()(
  "GlobalVar",
  Schema.Struct({
    attributes,
    name: WgslIdentifier,
    addressSpace: Schema.optionalKey(Schema.Literals(["private", "workgroup", "uniform", "storage"])),
    access: Schema.optionalKey(Ast.AccessMode),
    type: Schema.optionalKey(Ast.Type),
    value: Schema.optionalKey(Ast.Expression),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (value) =>
        value.access === undefined || value.addressSpace === "storage" || "only storage variables take an access mode",
      {
        identifier: "GlobalVarAccess",
        title: "storage access mode",
        description: "an access mode only on storage variables"
      }
    ),
    Schema.makeFilter(
      (value) => value.type !== undefined || value.value !== undefined || "a var needs a type, an initializer or both",
      {
        identifier: "GlobalVarTypeOrValue",
        title: "typed or initialized var",
        description: "a var with a type, an initializer or both"
      }
    )
  )
) {}

/**
 * `override name: T = value;`: a constant the pipeline can set. It needs a
 * type, a default or both.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Override extends Schema.TaggedClass<Override, { readonly Override: unique symbol }>()(
  "Override",
  Schema.Struct({
    attributes,
    name: WgslIdentifier,
    type: Schema.optionalKey(Ast.Type),
    value: Schema.optionalKey(Ast.Expression),
    ...Trivia.fields
  }).check(
    Schema.makeFilter(
      (options) =>
        options.type !== undefined || options.value !== undefined || "an override needs a type, a default or both",
      {
        identifier: "OverrideTypeOrValue",
        title: "typed or defaulted override",
        description: "an override with a type, a default or both"
      }
    )
  )
) {}

/**
 * `alias Name = T;`.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Alias extends Schema.TaggedClass<Alias, { readonly Alias: unique symbol }>()("Alias", {
  name: WgslIdentifier,
  type: Ast.Type,
  ...Trivia.fields
}) {}

/**
 * Any module-scope declaration. Module-scope `const` and `const_assert` are
 * the statement nodes {@link Ast.Const} and {@link Ast.ConstAssert}.
 *
 * @since 0.0.0
 * @category declarations
 */
export const Declaration = Schema.Union([Struct, Fn, GlobalVar, Override, Alias, Ast.Const, Ast.ConstAssert])

/**
 * @since 0.0.0
 * @category declarations
 */
export type Declaration = typeof Declaration.Type

/**
 * A whole WGSL module: its directives, then its declarations.
 *
 * @since 0.0.0
 * @category declarations
 */
export class Module extends Schema.TaggedClass<Module, { readonly Module: unique symbol }>()("Module", {
  directives: Schema.Array(Directive),
  declarations: Schema.Array(Declaration)
}) {}
