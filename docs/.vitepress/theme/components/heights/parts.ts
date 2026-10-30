import { tv } from 'tailwind-variants/lite'

/**
 * The parts of one pass at its gauge, the settings a reader moves above the
 * pixel grid map and the height against distance with its uncertainties,
 * each drawing on a raised plate with the hairline edge, with the height and
 * the samples it rests on read out beneath in the numerals. A reduction is
 * picked from a row of pills, the one picked washed in the tint, and a
 * setting a reader drags writes its name and value on one row above its
 * track. A sample the reduction drops is a ring in the ink, a sample it
 * keeps a dot of Toronto washed over the clear, and the height itself the
 * Apricot line, each interval drawn in the ink but the spread's, which is
 * quiet, the analytic and the SWOT ones dashed apart.
 */
export const PARTS = tv({
  slots: {
    analytic : 'pen-ink stroke-2 dash-unknown',
    axis     : 'pen-grid',
    band     : 'veil-toronto-shown/16',
    bar      : 'pen-ink stroke-2',
    base     : '@container grid gap-14',
    beyond   : 'fill-quiet',
    bin      : 'veil-toronto-shown/70',
    choice   : 'flex flex-wrap gap-x-14 gap-y-8',
    dropped  : 'fill-raised stroke-ink stroke-1',
    edge     : 'pen-ink stroke-2 dash-datum',
    fill     : 'absolute inset-y-0 left-0 rounded-3 bg-link',
    gauge    : 'fill-celadon-shown stroke-raised stroke-2',
    height   : 'stroke-apricot-shown stroke-2',
    interval : 'pen-ink stroke-2',
    kept     : 'veil-toronto-shown/55',
    key      : 'stroke-grid',
    knob     : 'absolute top-1/2 size-14 -translate-1/2 rounded-8 bg-link ring-2 ring-raised focus-visible:focus-ring',
    label    : 'fill-quiet font-numerals text-11',
    name     : 'tm-caps text-quiet',
    plate    : 'wide-children overflow-hidden rounded-8 border border-rule bg-raised',
    readout  : 'm-0 flex flex-wrap gap-x-24 gap-y-8 font-numerals text-13',
    ring     : 'pen-quiet dash-unknown',
    setting  : 'grid grid-cols-tile items-baseline gap-6',
    spread   : 'pen-quiet dash-dotted',
    surfaces : 'col-span-full flex flex-wrap gap-x-14 gap-y-8',
    swot     : 'pen-ink stroke-2 dash-bench',
    term     : 'tm-caps text-quiet',
    track    : 'relative col-span-full my-6 h-6 cursor-pointer rounded-3 bg-sunken',
    value    : 'font-numerals text-13 tabular-nums',
    wide     : 'pen-quiet stroke-2',
    worth    : 'm-0 tabular-nums',

    option: [
      'tm-caps cursor-pointer rounded-12 border border-rule px-12 py-4 text-quiet',
      'duration-hover data-focus-visible:focus-ring motion-safe:transition-colors on:bg-tint on:text-link'
    ],

    settings: 'grid grid-cols-settings gap-x-24 gap-y-14 rounded-8 border border-rule bg-raised px-14 py-12'
  }
})()
