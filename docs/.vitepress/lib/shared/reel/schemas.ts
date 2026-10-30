import type { Scheme } from '../identity/palette.ts'

/**
 * How a reel is written: `width` pixels across, sized for the README's column
 * on GitHub beside the repository's sidebar, each frame shown for `delay`
 * milliseconds, a step GIF's hundredths of a second hold exactly, in the site's
 * `scheme`, and never past `budget` bytes. The README's own reel is written to
 * `file` under the repository's root.
 */
export interface Reeling {
  budget : number
  delay  : number
  file   : string
  scheme : Scheme
  width  : number
}

export const REELING: Reeling = {
  budget : 3_000_000,
  delay  : 40,
  file   : 'docs/assets/reel.gif',
  scheme : 'dark',
  width  : 800
}
