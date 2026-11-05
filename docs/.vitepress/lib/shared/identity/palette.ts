import source from '../../rendered/palette.json' with { type: 'json' }

/**
 * A palette color or a role, as the site names the custom property it declares
 * for either.
 */
export type ColorName = PaletteName | RoleName

/**
 * A color the palette declares rather than mixes, as a hue, a label's hue, or a
 * neutral.
 */
export type DeclaredName = keyof typeof source.ladders

/**
 * A mark the project sets, as the path of its file.
 */
export type EmblemPath = keyof typeof source.emblems

export type PaletteName = keyof typeof source.colors

type RampStepName = keyof typeof source.ramp_steps

export type RoleName = keyof typeof source.roles.pairs

/**
 * One of the two color schemes each role holds a color for.
 */
export type Scheme = keyof Pair

/**
 * The side a mark's size measures.
 */
export type Side = 'height' | 'width'

/**
 * A role laid over whatever sits beneath it, as the site names the custom
 * property it declares for it.
 */
export type TranslucentName = keyof typeof source.roles.translucent

/**
 * One mark the project sets, with the palette color each class its file
 * paints takes and the sizes the identity page shows it at.
 */
interface Emblem {
  fills : Readonly<Record<string, PaletteName>>
  size  : Sizing
}

/**
 * One row of colors the identity page sets out together, under the caption the
 * row takes.
 */
interface Group {
  colors : DeclaredName[]
  label  : string
}

/**
 * A role holding one palette color per scheme, beside whether it is a ground,
 * a mark, or words, as its type in `tidemark.identity.schemas` declares.
 */
interface Kinded extends Pair {
  kind : 'ground' | 'mark' | 'text'
}

/**
 * What one role colors, as one sentence under the name of the role's custom
 * property, beside the color a shown or a text ramp step is filed under, which
 * a named role leaves empty.
 */
interface Meaning {
  color : DeclaredName | null
  role  : RoleName | TranslucentName
  says  : string
}

/**
 * One color laid over whatever sits beneath it, at the share each scheme sets,
 * named as a palette color or as a role that holds one color per scheme.
 */
interface Mix {
  color : ColorName
  dark  : number
  light : number
}

/**
 * The palette color one role takes under each scheme.
 */
export interface Pair {
  dark  : PaletteName
  light : PaletteName
}

/**
 * The mix toward black or white that produces one ramp step, beside the color
 * it produces.
 */
export interface RampStep {
  chroma : number
  hex    : string
  share  : number
  toward : 'black' | 'white'
}

/**
 * One ramp step beside the color it mixes from and its own name.
 */
interface Rung {
  color : PaletteName
  name  : string
  step  : RampStep
}

/**
 * The sizes the identity page shows one mark at, in CSS pixels along the side
 * that sizes it, from the least a reader can set it to up to the most, and the
 * size it rests at, as `Sizing` in `tidemark.identity.schemas` declares them.
 */
interface Sizing {
  least : number
  most  : number
  shown : number
  side  : Side
}

/**
 * Where each color stands on a rule running from black through its own color
 * to white, as the percentage of the way from black, under the color.
 */
export const ALONG       = source.along as Record<PaletteName, number>
/**
 * The least contrast WCAG asks of a mark and of text against the ground
 * beneath it.
 */
export const CONTRASTS   = source.contrasts
/**
 * Each mark the project sets, under the path of its file, in the order the
 * palette files them.
 */
export const EMBLEMS     = source.emblems as Record<EmblemPath, Emblem>
/**
 * The CSS that derives each ramp step from its color, under the ramp step's
 * token.
 */
export const EXPRESSIONS = source.expressions as Partial<Record<PaletteName, string>>
/**
 * The rows the identity page sets the declared colors out in, in its order.
 */
export const GROUPS      = source.groups as readonly Group[]
/**
 * Whichever of body text's two colors reads on each color, under the color.
 */
export const INKS        = source.inks as Record<PaletteName, PaletteName>
/**
 * Each declared color beside its ramp steps, from the darkest to the lightest,
 * under the color.
 */
export const LADDERS     = source.ladders as Record<DeclaredName, readonly PaletteName[]>
/**
 * What each role colors, in the order the identity page lists the roles, the
 * named roles first and each color's shown and text ramp steps after them.
 */
export const MEANINGS    = source.meanings as readonly Meaning[]
export const NAMES       = source.names as Record<PaletteName, string>
export const PALETTE     = source.colors as Record<PaletteName, string>
export const RAMP_STEPS  = source.ramp_steps as Record<RampStepName, Rung>
/**
 * What each declared color is for, under the color.
 */
/**
 * How each color is made, a declared color as declared and a ramp step as its
 * mix in words, under the color.
 */
export const RECIPES     = source.recipes as Record<PaletteName, string>
export const ROLES       = source.roles.pairs as Record<RoleName, Kinded>
/**
 * Each scheme a role holds a color for, the light one first as `light-dark()`
 * takes them.
 */
export const SCHEMES     = source.schemes as readonly Scheme[]
/**
 * The value every role's custom property takes under each scheme alone,
 * written against the properties it names, under the scheme.
 */
const SCOPED             = source.scoped as Record<Scheme, Record<string, string>>
/**
 * The hues a chart colors its series with, in the order a chart takes them.
 */
export const SERIES      = source.series as readonly DeclaredName[]
/**
 * The hex each role holding one color per scheme takes under each scheme.
 */
const SHADES             = source.shades as Record<Scheme, Record<RoleName, string>>
export const SHOWN       = source.roles.shown as Record<keyof typeof source.roles.shown, Pair>
/**
 * The role each color's text ramp step takes, under the color's name.
 */
export const TEXT        = source.roles.worded as Record<keyof typeof source.roles.worded, RoleName>
export const TRANSLUCENT = source.roles.translucent as Record<TranslucentName, Mix>
/**
 * Where the palette sets each color, under the color, as each role and the
 * scheme it takes the color under, each mark, and each place in the series.
 */
export const USES        = source.uses as Record<PaletteName, readonly string[]>

/**
 * A declared value, under its name after `--tm-`, as the custom property the
 * site declares it as, such as `stroke-1.3` for a stroke weight.
 */
export const declared = (name: string): string => `var(${property(name)})`

/**
 * The custom property the site declares a value as, under the value's name
 * after `--tm-`, each point escaped, since a scale's step is named for the
 * value it holds, as in `1.75`.
 */
export const property = (name: string): string => `--tm-${name.replaceAll('.', String.raw`\.`)}`

/**
 * Every role's custom property as `scheme` alone sets it, which a part of a
 * page drawn under that scheme declares for itself, whichever scheme the site
 * shows, since the root settles each role on the site's own.
 */
export const scopedTo = (scheme: Scheme): Record<string, string> =>
  Object.fromEntries(Object.entries(SCOPED[scheme]).map(([name, value]) => [property(name), value]))

/**
 * A palette color, or a role holding one color per scheme, as the hex it takes
 * under `scheme`.
 */
export const shadeOf = (name: ColorName, scheme: Scheme): string =>
  name in SHADES[scheme] ? SHADES[scheme][name as RoleName] : PALETTE[name as PaletteName]

/**
 * A palette color or a role as the custom property the site declares for it.
 */
export const swatch = (name: ColorName | TranslucentName): string => declared(name)

/**
 * The custom properties a part takes to be tinted in the palette color
 * `name`, its step shown as a mark and its step for words, which a widget
 * hands the parts it draws in that hue.
 */
export const hued = (name: PaletteName): Readonly<Record<'--tm-hue' | '--tm-hue-text', string>> => ({
  '--tm-hue'      : swatch(`${name}-shown` as PaletteName),
  '--tm-hue-text' : swatch(`${name}-text` as PaletteName)
})

/**
 * A palette color, or a role holding one color per scheme, as the custom
 * property of the palette color it takes under `scheme`.
 */
export const swatchUnder = (name: ColorName, scheme: Scheme): string => SCOPED[scheme][name] ?? swatch(name)
