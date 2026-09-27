import source from './palette.json' with { type: 'json' }

export type PaletteName = keyof typeof source.colors

export type RoleName = keyof typeof source.roles.pairs

/**
 * The palette color one role takes under each scheme.
 */
export interface Pair {
  dark  : PaletteName
  light : PaletteName
}

/**
 * One color laid over whatever sits beneath it, at the share each scheme sets.
 */
interface Mix {
  color : PaletteName
  dark  : number
  light : number
}

export const PALETTE = source.colors as Record<PaletteName, string>
export const RAMPS   = source.ramps
export const ROLES   = source.roles.pairs as Record<RoleName, Pair>
const RULE           = source.roles.rule as Mix
export const SHOWN   = source.roles.shown as Record<keyof typeof source.roles.shown, Pair>
export const TEXT    = source.roles.text as Record<keyof typeof source.roles.text, Pair>

const property = (name: string): string => `--tm-${name}`

/**
 * One value under each scheme, written once where the two agree and through
 * `light-dark()` where they differ, which picks by the page's `color-scheme`,
 * the property VitePress sets beside its dark class.
 */
const switched = (light: string, dark: string): string =>
  light === dark ? light : `light-dark(${light}, ${dark})`

/**
 * The two colors of a pair as one value, which the page's scheme picks between.
 */
export const paired = (pair: Pair): string => switched(swatch(pair.light), swatch(pair.dark))

/**
 * Writes every color of the palette onto the root, then every role, each
 * reading the palette color each scheme gives it.
 */
export function paletteCss(
  palette : Record<string, string> = PALETTE,
  roles   : Record<string, Pair>   = ROLES,
  rule    : Mix                    = RULE
): string {
  const mixed = (share: number) => `color-mix(in srgb, ${swatch(rule.color)} ${share}%, transparent)`
  const lines = [
    ...Object.entries(palette),
    ...Object.entries(roles).map(([name, pair]) => [name, paired(pair)]),
    ['rule', switched(mixed(rule.light), mixed(rule.dark))]
  ].map(([name, value]) => `  ${property(name!)}: ${value};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A palette color as the custom property the site declares for it.
 */
export const swatch = (name: PaletteName): string => `var(${property(name)})`
