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
    ...Object.entries(roles).map(([name, pair]) => [name, switched(swatch(pair.light), swatch(pair.dark))]),
    ['rule', switched(mixed(rule.light), mixed(rule.dark))]
  ].map(([name, value]) => `  ${property(name!)}: ${value};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A palette color or a role as the custom property the site declares for it.
 */
export const swatch = (name: PaletteName | RoleName): string => `var(${property(name)})`
