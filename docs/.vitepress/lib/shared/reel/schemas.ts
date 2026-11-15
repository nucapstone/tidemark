import type { Scheme } from '../identity/palette.ts'

/**
 * How a reel is written: `width` pixels across, which the README stretches to
 * its column's width, each frame shown for `delay` milliseconds, where 20 is
 * the shortest hold a GIF's hundredths of a second store that browsers play at
 * its true length, since they slow a hold of 10 or less to 100, in the site's
 * `scheme`, and never past `budget` bytes. The README's own reel is written to
 * `file` under the repository's root. Where a reel runs past its budget, each
 * pixel moving `hold.within` or less stands as it was between refreshes, at
 * most `hold.longest` milliseconds apart. A pass's light eases to none where it
 * would stand at `least`.
 */
export interface Reeling {
  budget : number
  delay  : number
  file   : string
  hold   : { longest: number, within: number }
  least  : number
  scheme : Scheme
  width  : number
}

export const REELING: Reeling = {
  budget : 3_200_000,
  delay  : 20,
  file   : 'docs/assets/reel.gif',
  hold   : { longest: 160, within: 12 },
  least  : 0.3,
  scheme : 'dark',
  width  : 800
}
