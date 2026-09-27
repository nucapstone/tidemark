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

type TranslucentName = keyof typeof source.roles.translucent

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

export const PALETTE     = source.colors as Record<PaletteName, string>
export const RAMPS       = source.ramps
export const ROLES       = source.roles.pairs as Record<RoleName, Pair>
export const SHOWN       = source.roles.shown as Record<keyof typeof source.roles.shown, Pair>
/**
 * The role each color's text step takes, under the color's name.
 */
export const TEXT        = source.roles.worded as Record<keyof typeof source.roles.worded, RoleName>
export const TRANSLUCENT = source.roles.translucent as Record<TranslucentName, Mix>

/**
 * The value of every custom property the site declares on its root, a color's
 * hex or a role's value written against the properties it names, as
 * `Palette.properties` in `tidemark.identity.schemas` writes each one.
 */
const PROPERTIES = source.properties as Record<string, string>

const property = (name: string): string => `--tm-${name}`

/**
 * Writes every custom property the palette declares onto the root.
 */
export function paletteCss(properties: Readonly<Record<string, string>> = PROPERTIES): string {
  const lines = Object.entries(properties).map(([name, value]) => `  ${property(name)}: ${value};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A palette color or a role as the custom property the site declares for it.
 */
export const swatch = (name: ColorName): string => `var(${property(name)})`
