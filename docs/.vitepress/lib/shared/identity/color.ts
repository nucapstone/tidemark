import { type Oklch, formatHex, interpolate, oklch, wcagContrast } from 'culori'

import { CONTRASTS, type RampStep } from '../palette.ts'

/**
 * The contrast WCAG measures between a color and the ground beneath it,
 * beside whether it reaches the ratio `CONTRASTS` asks of a mark and the one
 * it asks of text.
 */
interface Contrast {
  mark  : boolean
  ratio : number
  text  : boolean
}

/**
 * Measures the contrast WCAG 2.2 defines between `color` and the `ground`
 * beneath it, and whether it reaches the ratio asked of a mark and of text.
 */
export function contrast(color: string, ground: string): Contrast {
  const ratio = wcagContrast(color, ground)
  return { mark: ratio >= CONTRASTS.mark, ratio: ratio, text: ratio >= CONTRASTS.text }
}

/**
 * Reads the lightness of `color` in the oklch color space, from 0 at black to
 * 1 at white.
 */
export const lightness = (color: string): number => oklch(color)!.l

/**
 * Mixes `base` toward black or white at the share a ramp step gives, as a
 * browser computes `color-mix(in oklch, <base>, <toward> <share>%)`, with the
 * mix's chroma scaled by the ramp step's `chroma`, as the relative color
 * `RampStep.expression` in `tidemark.identity.schemas` writes scales it.
 */
export function mixed(
  base                      : string,
  { chroma, share, toward } : Pick<RampStep, 'chroma' | 'share' | 'toward'>
): Oklch {
  const mix = oklch(interpolate([base, toward], 'oklch')(share / 100))
  return { ...mix, c: mix.c * chroma }
}

/**
 * Mixes `base` as `mixed` does while keeping the whole of the mix's chroma,
 * which is the color a ramp step that keeps less of it passes through, written
 * as a hex.
 */
export const unscaled = (base: string, { share, toward }: Pick<RampStep, 'share' | 'toward'>): string =>
  formatHex(mixed(base, { chroma: 1, share: share, toward: toward }))
