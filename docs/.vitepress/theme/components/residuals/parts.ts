import { tv } from 'tailwind-variants/lite'

/**
 * The parts of the residuals figure, each gauge's residuals on one axis
 * beneath a choice of how far the axis reaches, on a raised plate with the
 * hairline edge. A median takes Toronto, filled where the lab rates the gauge
 * high and a ring otherwise, the goal around zero a Celadon band, and an
 * uncertain anchor's offset and a median past the axis take Apricot. A row
 * the pointer or the keyboard's focus holds is washed in the sunken ground.
 */
export const PARTS = tv({
  slots: {
    base      : '@container grid gap-14',
    choice    : 'flex flex-wrap gap-x-14 gap-y-8',
    goal      : 'veil-celadon-shown/16',
    goalEdge  : 'pen-celadon-shown',
    goalLabel : 'fill-celadon-shown font-numerals text-11',
    grid      : 'pen-grid',
    hit       : 'fill-transparent group-hover:fill-sunken group-focus-visible:fill-sunken',
    label     : 'fill-quiet font-numerals text-11',
    median    : 'fill-toronto-shown stroke-raised stroke-2',
    hollow    : 'fill-raised stroke-toronto-shown stroke-2',
    name      : 'fill-ink text-13',
    offset    : 'pen-apricot-shown dash-unknown',
    past      : 'fill-apricot-shown',
    plate     : 'wide-children overflow-hidden rounded-8 border border-rule bg-raised',
    row       : 'group outline-none',
    section   : 'fill-quiet caps',
    spread    : 'pen-toronto-shown stroke-2',
    zero      : 'pen-quiet stroke-1',

    option: [
      'cursor-pointer rounded-12 border border-rule px-12 py-4 caps text-quiet',
      'duration-hover data-focus-visible:focus-ring motion-safe:transition-colors on:bg-tint on:text-link'
    ]
  }
})()
