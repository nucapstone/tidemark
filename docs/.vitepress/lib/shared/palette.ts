import source from './palette.json' with { type: 'json' }

/**
 * A palette color or a role, as the site names the custom property it declares
 * for either.
 */
export type ColorName = PaletteName | RoleName

export type PaletteName = keyof typeof source.colors

export type RoleName = keyof typeof source.roles.pairs

/**
 * One of the two color schemes each role holds a color for.
 */
export type Scheme = keyof Pair

type StepName = keyof typeof source.steps

type TranslucentName = keyof typeof source.roles.translucent

/**
 * A role holding one palette color per scheme, beside whether it is a ground,
 * a mark, or words, as its type in `tidemark.identity.schemas` declares.
 */
interface Kinded extends Pair {
  kind : 'ground' | 'mark' | 'text'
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
 * One ramp step beside the color it mixes from and its own name.
 */
interface Rung {
  color : PaletteName
  name  : string
  step  : Step
}

/**
 * The mix toward black or white that produces one ramp step, beside the color
 * it produces.
 */
export interface Step {
  chroma : number
  hex    : string
  share  : number
  toward : 'black' | 'white'
}

/**
 * The least contrast WCAG asks of a mark and of text against the ground
 * beneath it.
 */
export const CONTRASTS   = source.contrasts
export const PALETTE     = source.colors as Record<PaletteName, string>
/**
 * The value of every custom property the site declares on its root, a color's
 * hex or a role's value written against the properties it names, as
 * `Palette.properties` in `tidemark.identity.schemas` writes each one.
 */
const PROPERTIES         = source.properties as Record<string, string>
export const ROLES       = source.roles.pairs as Record<RoleName, Kinded>
/**
 * Each scheme a role holds a color for, the light one first as `light-dark()`
 * takes them.
 */
export const SCHEMES     = source.schemes as readonly Scheme[]
/**
 * The hex each role holding one color per scheme takes under each scheme.
 */
const SHADES             = source.shades as Record<Scheme, Record<RoleName, string>>
export const SHOWN       = source.roles.shown as Record<keyof typeof source.roles.shown, Pair>
export const STEPS       = source.steps as Record<StepName, Rung>
/**
 * The role each color's text step takes, under the color's name.
 */
export const TEXT        = source.roles.worded as Record<keyof typeof source.roles.worded, RoleName>
export const TRANSLUCENT = source.roles.translucent as Record<TranslucentName, Mix>

const property = (name: string): string => `--tm-${name}`

/**
 * Writes every custom property the palette declares onto the root.
 */
export function paletteCss(properties: Readonly<Record<string, string>> = PROPERTIES): string {
  const lines = Object.entries(properties).map(([name, value]) => `  ${property(name)}: ${value};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A palette color, or a role holding one color per scheme, as the hex it takes
 * under `scheme`.
 */
export const shadeOf = (name: ColorName, scheme: Scheme): string =>
  name in SHADES[scheme] ? SHADES[scheme][name as RoleName] : PALETTE[name as PaletteName]

/**
 * A palette color or a role as the custom property the site declares for it.
 */
export const swatch = (name: ColorName): string => `var(${property(name)})`
