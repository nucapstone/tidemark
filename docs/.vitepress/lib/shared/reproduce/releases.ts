import type { Replayable } from '../sandbox/schemas.ts'

/**
 * Sets a count of gigabytes to one decimal place in the unit's short form.
 */
const GIGABYTES = new Intl.NumberFormat('en-US', {
  maximumFractionDigits : 1,
  style                 : 'unit',
  unit                  : 'gigabyte'
})

/**
 * Words for the download a replay of `release` takes, in decimal gigabytes,
 * as the overview states it.
 */
export const downloadOf = (release: Replayable): string => `About ${GIGABYTES.format(release.bytes / 1e9)}`
