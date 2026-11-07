import { type Point, percent } from '@tidemark/kit/drawing'

/**
 * Where a chip stands, a share of the plate holding it, so it keeps the site's
 * type size whatever the drawing scales to.
 */
export const placed = ([x, y]: Point, across: number, down: number, hue: string): Record<string, string> => ({
  '--tm-hue' : hue,
  left       : percent(x / across),
  top        : percent(y / down)
})

/**
 * A hue between the cold and the warm of the air, at a `warm` from nothing to one.
 */
export const airHue = (warm: number): string =>
  `color-mix(in srgb, var(--tm-october-shown) ${Math.round(warm * 100)}%, var(--tm-toronto-shown))`

/**
 * A reading in words short enough to stand on a chip.
 */
export const reads = (cm: number): string => {
  const size = Math.abs(cm)
  if (size < 0.05) return 'reads true'
  return `${size.toFixed(1)} cm ${cm > 0 ? 'long' : 'short'}`
}

/**
 * What the chip a reader drags carries, saying it goes up and down.
 */
export const UPDOWN = (
  <svg aria-hidden='true' class='size-12 shrink-0 fill-none stroke-current stroke-1.5' viewBox='0 0 12 12'><path d='M6 1 V11 M3.5 3.5 L6 1 L8.5 3.5 M3.5 8.5 L6 11 L8.5 8.5' stroke-linecap='round' stroke-linejoin='round' /></svg>
)
