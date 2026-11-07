import { tv } from 'tailwind-variants/lite'

/**
 * The parts of one pass at its gauge, the settings a reader moves above one
 * drawing on a raised plate with the hairline edge. A reduction is picked
 * from a row of pills, the one picked washed in the tint, on one row with the
 * surfaces' switches, and a setting a reader drags writes its name and value
 * on one row above its track. The drawing lays the pass's cells in Toronto on
 * the sea around the gauge in Celadon, inside the dashed reach ring, and
 * stacks each usable sample as a bead of Toronto in its centimeter's bin
 * beside it, the height the Apricot line through them and the clipped tails
 * washed in Apricot, under the height read out as one figure in the title
 * face with its words in the text face, and sets each uncertainty as a
 * rounded bar of Toronto, the spread's faded, its labels in small capitals.
 */
export const PARTS = tv({
  slots: {
    axis     : 'pen-grid',
    bar      : 'pen-ink stroke-2',
    base     : '@container grid gap-14',
    bead     : 'pass-bead',
    bound    : 'pen-apricot-shown stroke-2 dash-datum',
    cell     : 'pass-cell',
    choice   : 'flex flex-wrap gap-x-14 gap-y-8',
    clipped  : 'fill-apricot-text font-numerals text-11 tracking-0.06 uppercase',
    edge     : 'pen-ink stroke-2 dash-datum',
    fill     : 'absolute inset-y-0 left-0 rounded-3 bg-link',
    gauge    : 'fill-celadon-shown stroke-raised stroke-2',
    height   : 'stroke-apricot-shown stroke-2',
    figure   : 'm-0 font-title text-32/normal text-ink tabular-nums',
    interval : 'fill-toronto-shown',
    knob     : 'absolute top-1/2 size-14 -translate-1/2 rounded-8 bg-link ring-2 ring-raised focus-visible:focus-ring',
    label    : 'fill-quiet font-numerals text-11 tracking-0.06 uppercase',
    name     : 'caps text-quiet',
    picks    : 'col-span-full flex flex-wrap items-center justify-between gap-x-24 gap-y-14',
    plate    : 'relative overflow-hidden rounded-8 border border-rule bg-raised',
    readout  : 'absolute grid content-start gap-4 text-center data-beside:text-end',
    ring     : 'pen-ink dash-unknown',
    sea      : 'fill-water',
    said     : 'm-0 font-text text-15/normal text-quiet',
    sheet    : 'block h-auto w-full',
    setting  : 'grid grid-cols-tile items-baseline gap-6',
    spread   : 'fill-toronto-shown opacity-35',
    surfaces : 'flex flex-wrap gap-x-14 gap-y-8',
    tail     : 'veil-apricot-shown/10',
    track    : 'relative col-span-full my-6 h-6 cursor-pointer rounded-3 bg-rule',
    value    : 'font-numerals text-13 uppercase tabular-nums',

    option: [
      'cursor-pointer rounded-12 border border-rule px-12 py-4 caps text-quiet',
      'duration-hover data-focus-visible:focus-ring motion-safe:transition-colors on:bg-tint on:text-link'
    ],

    settings: 'grid grid-cols-settings gap-x-24 gap-y-14 rounded-8 border border-rule px-14 py-12',
    tails   : 'opacity-0 duration-enter ease-glide data-shown:opacity-100 motion-safe:transition-opacity'
  }
})()
