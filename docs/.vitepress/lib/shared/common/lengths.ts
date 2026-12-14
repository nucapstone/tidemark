/**
 * How a length's figure is written: to `places` decimal places, or to as few
 * as it needs up to `places` where `trimmed`, with a plus sign before a
 * positive value where `signed`.
 */
export interface Figuring {
  readonly places?  : number
  readonly signed?  : boolean
  readonly trimmed? : boolean
}

/**
 * Each format a figure has been written in, under the places, the sign, and
 * the trimming it was built for, so a figure redrawn on every frame builds
 * none.
 */
const FORMATS = new Map<string, Intl.NumberFormat>()
/**
 * The parts of a figure written in the site's own marks, the minus sign rather
 * than the hyphen and a thin space between thousands rather than a comma.
 */
const MARKS: Readonly<Partial<Record<Intl.NumberFormatPartTypes, string>>> = { group: ' ', minusSign: '−' }

/**
 * A length in centimeters as every residual figure and readout sets it, its
 * figure as `figure` writes it, to a tenth unless `figuring` says otherwise.
 */
export const centimeters = (value: number, figuring: Figuring = {}): string => `${figure(value, figuring)} cm`

/**
 * `value`'s figure, rounded half away from zero on its decimal digits, with
 * the minus sign before a negative value, no sign where it rounds to zero,
 * and a thin space between thousands.
 */
export function figure(value: number, { places = 1, signed = false, trimmed = false }: Figuring = {}): string {
  const key    = `${places} ${signed} ${trimmed}`
  const format = FORMATS.get(key) ?? new Intl.NumberFormat('en-US', {
    maximumFractionDigits : places,
    minimumFractionDigits : trimmed ? 0 : places,
    signDisplay           : signed ? 'exceptZero' : 'negative'
  })
  FORMATS.set(key, format)
  return format.formatToParts(value).map(part => MARKS[part.type] ?? part.value).join('')
}

/**
 * A height in meters to the centimeter, with its sign where `signed`.
 */
export const meters = (value: number, signed = false): string => `${figure(value, { places: 2, signed })} m`
