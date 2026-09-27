import * as palette from '../../lib/shared/palette.ts'

export type Scheme = (typeof SCHEMES)[number]

export const SCHEMES = ['dark', 'light'] as const

/**
 * A palette color, or a role holding one color per scheme, as the color it
 * takes under `scheme`.
 */
export const shadeOf = (name: palette.PaletteName | palette.RoleName, scheme: Scheme): string =>
  name in palette.ROLES
    ? palette.PALETTE[palette.ROLES[name as palette.RoleName][scheme]]
    : palette.PALETTE[name as palette.PaletteName]
