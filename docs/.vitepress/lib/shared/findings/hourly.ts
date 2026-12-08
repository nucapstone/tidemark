import levelled from '../../rendered/levels.json' with { type: 'json' }

/**
 * NOAA's hourly level at Portland in centimeters on NAVD 88, from the
 * instant of the hour `first` names, one level for each hour after it.
 */
export const HOURLY: { readonly first: number, readonly levels: readonly (number | null)[] } = {
  first  : Date.parse(`${levelled.first}:00Z`),
  levels : levelled.hours.level
}

/**
 * The hourly levels that hold a reading.
 */
export const HOURLY_KNOWN: readonly number[] = HOURLY.levels.filter(level => level !== null)

export type Bands = readonly (readonly [lo: number, hi: number] | undefined)[]

/**
 * The lowest and the highest of NOAA's hourly levels in each of `count` equal
 * spans from the instant `from` to `to`, or `undefined` for a span holding no
 * hour, which a figure draws as a band where the hours outrun its pixels.
 */
export function bandedHours(from: number, to: number, count: number): Bands {
  const bands: ([lo: number, hi: number] | undefined)[] = Array.from({ length: count })
  HOURLY.levels.forEach((level, hour) => {
    const at = Math.round((HOURLY.first + hour * 36e5 - from) / (to - from) * (count - 1))
    const band = bands[at]
    if (level === null || at < 0 || at >= count) return
    if (band) [band[0], band[1]] = [Math.min(band[0], level), Math.max(band[1], level)]
    else bands[at] = [level, level]
  })
  return bands
}
