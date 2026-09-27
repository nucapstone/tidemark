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
export const TRANSLUCENT = source.roles.translucent as Record<TranslucentName, Mix>

const property = (name: string): string => `--tm-${name}`

/**
 * One value under each scheme, written once where the two agree and through
 * `light-dark()` where they differ, which picks by the page's `color-scheme`,
 * the property VitePress sets beside its dark class.
 */
const switched = (light: string, dark: string): string =>
  light === dark ? light : `light-dark(${light}, ${dark})`

/**
 * Writes every color of the palette onto the root, then every role, each
 * reading the palette color each scheme gives it, and last every translucent
 * role, each laying its color over whatever sits beneath it.
 */
export function paletteCss(
  palette     : Record<string, string> = PALETTE,
  roles       : Record<string, Pair>   = ROLES,
  translucent : Record<string, Mix>    = TRANSLUCENT
): string {
  const laid = ({ color }: Mix, share: number) =>
    `color-mix(in srgb, ${swatch(color)} ${share}%, transparent)`
  const lines = [
    ...Object.entries(palette),
    ...Object.entries(roles).map(([name, pair]) => [name, switched(swatch(pair.light), swatch(pair.dark))]),
    ...Object.entries(translucent).map(([name, mix]) =>
      [name, switched(laid(mix, mix.light), laid(mix, mix.dark))])
  ].map(([name, value]) => `  ${property(name!)}: ${value};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A palette color or a role as the custom property the site declares for it.
 */
export const swatch = (name: ColorName): string => `var(${property(name)})`
