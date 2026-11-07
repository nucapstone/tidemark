import { tv } from 'tailwind-variants/lite'

/**
 * The parts of the pairing drawing, a made-up gauge level around one pass
 * beneath a choice of readings, on a raised plate with the hairline edge. The
 * readings and the line joining them take the quiet ink, SWOT's height and
 * the level it pairs with take Toronto, the window a Celadon band, and a
 * stretch past the window and the words naming no level take Apricot. A case
 * is picked from a row of pills, the one picked washed in the tint.
 */
export const PARTS = tv({
  slots: {
    axis       : 'pen-grid',
    base       : '@container grid gap-14',
    choice     : 'flex flex-wrap gap-x-14 gap-y-8',
    gap        : 'pen-apricot-shown stroke-1 dash-gap',
    joined     : 'pen-quiet',
    label      : 'fill-quiet font-numerals text-11',
    limit      : 'pen-celadon-shown',
    limitLabel : 'fill-celadon-shown font-numerals text-11',
    missing    : 'fill-apricot-shown font-numerals text-11',
    paired     : 'fill-raised stroke-toronto-shown stroke-2',
    pass       : 'pen-quiet stroke-1 dash-dotted',
    plate      : 'wide-children overflow-hidden rounded-8 border border-rule bg-raised',
    reading    : 'fill-quiet',
    residual   : 'pen-toronto-shown stroke-2',
    ruler      : 'pen-toronto-shown stroke-2',
    said       : 'fill-ink font-numerals text-11',
    swot       : 'fill-toronto-shown stroke-raised stroke-2',
    window     : 'veil-celadon-shown/16',

    option: [
      'cursor-pointer rounded-12 border border-rule px-12 py-4 caps text-quiet',
      'duration-hover data-focus-visible:focus-ring motion-safe:transition-colors on:bg-tint on:text-link'
    ]
  }
})()
