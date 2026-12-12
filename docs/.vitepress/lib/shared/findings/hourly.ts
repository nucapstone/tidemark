import levelled from '../../rendered/levels.json' with { type: 'json' }

/**
 * NOAA's lowest and highest hourly level at Portland in centimeters on
 * NAVD 88 over each span of `every` hours, from the instant of the hour
 * `first` names, one span after another.
 */
export const HOURLY: { readonly every: number, readonly first: number, readonly high: readonly (number | null)[], readonly low: readonly (number | null)[] } = {
  every : levelled.every,
  first : Date.parse(`${levelled.first}:00Z`),
  high  : levelled.hours.high,
  low   : levelled.hours.low
}

/**
 * The levels of the spans that hold a reading.
 */
export const HOURLY_KNOWN: readonly number[] = [...HOURLY.low, ...HOURLY.high].filter(level => level !== null)

export type Bands = readonly (readonly [lo: number, hi: number] | undefined)[]

/**
 * The lowest and the highest of NOAA's hourly levels in each of `count` equal
 * spans from the instant `from` to `to`, or `undefined` for a span holding no
 * level, which a figure draws as a band where the hours outrun its pixels.
 */
export function bandedHours(from: number, to: number, count: number): Bands {
  const bands: ([lo: number, hi: number] | undefined)[] = Array.from({ length: count })
  HOURLY.low.forEach((low, span) => {
    const high = HOURLY.high[span]
    const at   = Math.round((HOURLY.first + (span + 0.5) * HOURLY.every * 36e5 - from) / (to - from) * (count - 1))
    const band = bands[at]
    if (low === null || typeof high !== 'number' || at < 0 || at >= count) return
    if (band) [band[0], band[1]] = [Math.min(band[0], low), Math.max(band[1], high)]
    else bands[at] = [low, high]
  })
  return bands
}
