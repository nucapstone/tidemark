import type { DeclaredName } from '../identity/palette.ts'

/**
 * The palette's hue each kind of data the Credits set out takes, the hue the
 * site gives that kind elsewhere, such as the passes' apricot and the coast's
 * toronto.
 */
export const HUES = {
  'Coastlines'   : 'toronto',
  'Datums'       : 'october',
  'Gauges'       : 'celadon',
  'Satellites'   : 'apricot',
  'Seafloor'     : 'seacaller',
  'Survey Marks' : 'cashmere'
} as const satisfies Readonly<Record<string, DeclaredName>>

export type Kind = keyof typeof HUES
