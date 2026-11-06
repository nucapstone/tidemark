import { tv } from 'tailwind-variants/lite'

/**
 * The parts the studies' drawings stand on: the box a drawing sits in,
 * the raised frame the drawing fills at the column's own width, and the small
 * capitals its names take.
 */
export const PLATE = tv({
  slots: {
    base    : '@container grid gap-12',
    drawing : 'block touch-pan-y',
    frame   : 'relative overflow-hidden rounded-8 border border-rule bg-raised select-none',
    name    : 'fill-quiet font-numerals text-10.5 tracking-0.1 uppercase'
  }
})()

/**
 * The line on a drawing's face saying its sizes are a sketch.
 */
export const SKETCHED = 'The sizes here are illustrative, not measured.'
