import { tv } from 'tailwind-variants/lite'

/**
 * The parts of the residuals figure, each gauge's residuals on one axis
 * beneath a choice of how far the axis reaches and the key to its marks, on a
 * raised plate with the hairline edge, the wide layout giving way to the
 * narrow one where the column runs narrow. A median takes Toronto, filled
 * where the lab rates the gauge high and a ring otherwise, the goal around
 * zero a Celadon band, and an uncertain anchor's offset and an arrow past the
 * axis take Apricot. The heads over the names, the plot, and the pass counts
 * read on one line in the quiet ink at the names' size, and each section opens
 * on its heading in the ink above a hairline across the plate. A row the pointer holds is washed in the link's color,
 * and one the keyboard's focus holds is ringed in it as well.
 */
export const PARTS = tv({
  slots: {
    base      : 'grid gap-14',
    controls  : 'flex flex-wrap items-center justify-between gap-x-14 gap-y-8',
    goal      : 'veil-celadon-shown/16',
    goalEdge  : 'pen-celadon-shown',
    goalLabel : 'fill-celadon-shown font-numerals text-11 tracking-0.1 uppercase',
    grid      : 'pen-grid',
    divider   : 'pen-grid',
    head      : 'fill-quiet text-13 font-500',
    hollow    : 'fill-raised stroke-toronto-shown stroke-2',
    key       : 'static flex-row',
    median    : 'fill-toronto-shown stroke-raised stroke-2',
    name      : 'fill-ink text-13',
    offset    : 'pen-apricot-shown dash-unknown',
    past      : 'fill-apricot-shown',
    row       : 'group outline-none',
    section   : 'fill-ink text-13 font-500',
    spread    : 'pen-toronto-shown stroke-2',
    zero      : 'pen-quiet stroke-1',

    hit: [
      'fill-transparent group-hover:fill-link/12',
      'group-focus-visible:fill-link/12 group-focus-visible:stroke-link group-focus-visible:stroke-2'
    ]
  }
})()
