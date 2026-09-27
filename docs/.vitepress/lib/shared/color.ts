import { type Oklch, interpolate, oklch } from 'culori'

import type { Step } from './palette.ts'

/**
 * Mixes `base` toward black or white at the share `step` gives, as a browser
 * computes `color-mix(in oklch, <base>, <toward> <share>%)`, with the mix's
 * chroma scaled by the step's `chroma`, as the relative color
 * `Step.expression` in `tidemark.identity.schemas` writes scales it.
 */
export function mixed(
  base                      : string,
  { chroma, share, toward } : Pick<Step, 'chroma' | 'share' | 'toward'>
): Oklch {
  const mix = oklch(interpolate([base, toward], 'oklch')(share / 100))
  return { ...mix, c: mix.c * chroma }
}
