import type { Scheme } from '../identity/palette.ts'

/**
 * How a reel is written: `width` pixels across, sized for the README's column
 * on GitHub beside the repository's sidebar, each frame shown for `delay`
 * milliseconds, a step GIF's hundredths of a second hold exactly, in the site's
 * `scheme`, and never past `budget` bytes. The README's own reel is written to
 * `file` under the repository's root. Where a reel runs past its budget, each
 * pixel moving `hold.within` or less stands as it was between refreshes, at
 * most `hold.every` frames apart. A take of the craft eases a pass's light to
 * none where it would stand at `least`.
 */
export interface Reeling {
  budget : number
  delay  : number
  file   : string
  hold   : { every: number, within: number }
  least  : number
  scheme : Scheme
  width  : number
}

export const REELING: Reeling = {
  budget : 3_000_000,
  delay  : 40,
  file   : 'docs/assets/reel.gif',
  hold   : { every: 4, within: 12 },
  least  : 0.3,
  scheme : 'dark',
  width  : 800
}
