import type { Replayable } from '../sandbox/schemas.ts'

/**
 * Sets an instant as its short month and its day in UTC.
 */
const DAY = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' })
/**
 * Sets a count of gigabytes to one decimal place in the unit's short form.
 */
const GIGABYTES = new Intl.NumberFormat('en-US', {
  maximumFractionDigits : 1,
  style                 : 'unit',
  unit                  : 'gigabyte'
})

/**
 * The day GitHub published `release`, as its short month and its day in UTC.
 */
export const dayOf = (release: Replayable): string => DAY.format(new Date(release.published))

/**
 * Words for the download a replay of `release` takes, in decimal gigabytes,
 * as the overview states it.
 */
export const downloadOf = (release: Replayable): string => `About ${sizeOf(release)}`

/**
 * The bytes the assets of `release` take, in decimal gigabytes.
 */
export const sizeOf = (release: Replayable): string => GIGABYTES.format(release.bytes / 1e9)
