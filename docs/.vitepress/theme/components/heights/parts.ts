import { tv } from 'tailwind-variants/lite'

/**
 * Each surface type a sample sits over as the strip names it and the hue its
 * tile, its cells, and its beads take: the open sea in Toronto, the drawing's
 * trace, at its shown step; inland water in Seacaller at its own step on
 * either scheme, so on the dark one it stands a step darker than the sea's
 * lifted Toronto rather than level with it; and vegetation in Cashmere, the
 * drawings' sand and shore, at its shown step. No surface shares the gauge's
 * Celadon or the height's Apricot.
 */
export const SURFACE: Readonly<Record<string, { hue: keyof typeof HUED, named: string }>> = {
  aquatic_vegetation : { hue: 'cashmere', named: 'Vegetation' },
  continental_water  : { hue: 'seacaller', named: 'Inland' },
  open_ocean         : { hue: 'toronto', named: 'Ocean' }
}

/**
 * The text color each surface's hue sets on its tile's bar, and the paint its
 * cells and beads take, both from the one step the surface shows.
 */
export const HUED = {
  cashmere  : 'text-cashmere-shown',
  seacaller : 'text-seacaller',
  toronto   : 'text-toronto-shown'
} as const

const PAINT: Readonly<Record<keyof typeof HUED, string>> = {
  cashmere  : 'var(--tm-cashmere-shown)',
  seacaller : 'var(--tm-seacaller)',
  toronto   : 'var(--tm-toronto-shown)'
}

/**
 * The paint a sample's cell or bead takes over its surface, its fill and its
 * edge in its surface's hue, or nothing for the open sea, which the cell's
 * and the bead's own Toronto paints.
 */
export function painted(surface: string): Record<string, string> | undefined {
  const hue = SURFACE[surface]?.hue
  if (!hue || hue === 'toronto') return undefined
  return { fill: PAINT[hue], stroke: PAINT[hue] }
}

/**
 * The parts of one pass at its gauge, fixed: one raised plate with the
 * hairline edge holding the settings as a strip across its head above the
 * drawing. The strip opens on the gauge, a chip of one line that lists every
 * other gauge a pass reaches, beside the pass's number, cycle, and day. The
 * surfaces and the reduction each stand in a groove as tiles: a surface's
 * tile carries a bar in its surface's hue along its foot, which fills from
 * the left as the tile turns on and empties as it turns off, and the tile on
 * lifts onto the page with the frame's shadow, while the reduction's lifted
 * face slides under the tile picked. On the dark scheme the tile on and the
 * lifted face take a lighter ground than their groove, so they read raised
 * there too. A setting a reader drags writes its name and its value in small
 * capitals on one row above its track, its knob and fill gliding to a press
 * or a key and following a drag at once. The drawing lays the pass's cells
 * on the sea around the gauge in Celadon, each in its surface's hue, inside
 * the dashed reach ring, and stacks each usable sample as a bead of its
 * surface's hue in its bin beside it, the height the Apricot line through
 * them and the clipped tails washed in Apricot, under the height read out as
 * one figure in the title face over a hairline rule, the bootstrap's reach
 * in ink beneath it, and sets each uncertainty as a rounded bar of Toronto,
 * the spread's faded, two to a row beside the disc, every label in small
 * capitals with tabular figures.
 */
export const PARTS = tv({
  slots: {
    axis     : 'pen-grid',
    bar      : 'pen-ink stroke-2',
    bound    : 'pen-apricot-shown stroke-2 dash-datum',
    clipped  : 'fill-apricot-text caps tabular-nums',
    edge     : 'pen-ink stroke-2 dash-datum',
    figure   : 'm-0 border-b border-rule pb-4 font-title text-20/1.3 tracking-0.01 text-ink tabular-nums',
    gauge    : 'fill-celadon-shown stroke-raised stroke-2',
    height   : 'stroke-apricot-shown stroke-2',
    interval : 'fill-toronto-shown',
    label    : 'fill-quiet caps tabular-nums',
    measure  : 'fill-quiet caps tabular-nums',
    row      : 'fill-quiet caps tabular-nums',
    stated   : 'fill-quiet caps tabular-nums',
    name     : 'caps text-quiet',
    plate    : 'relative',
    readout  : 'absolute grid content-start gap-4 text-center data-beside:text-end',
    ring     : 'pen-ink dash-unknown',
    margin   : 'm-0 h-16 caps text-ink tabular-nums',
    sea      : 'fill-water',
    setting  : 'grid grid-cols-tile items-baseline gap-x-6',
    sheet    : 'block h-auto w-full',
    spread   : 'fill-toronto-shown opacity-35',
    tail     : 'veil-apricot-shown/10',
    value    : 'caps text-ink tabular-nums',

    base: '@container rounded-8 border border-rule bg-raised',

    bead : 'pass-bead',
    cell : 'pass-cell',

    at     : 'flex min-w-0 items-center gap-8',
    passed : 'caps whitespace-nowrap text-quiet tabular-nums',
    picked : 'truncate',
    chip   : 'min-h-30! py-3!',
    named  : 'flex! min-w-0 items-baseline gap-8',
    place  : 'col-span-full flex flex-wrap items-center justify-between gap-x-16 gap-y-4',

    groove: 'relative grid gap-3 rounded-10 wash-ink/6 p-3 shadow-groove',

    lifted : 'rounded-8 bg-page shadow-frame duration-enter ease-glide motion-safe:transition-transform dark:elevated-ink/12',
    under  : 'pointer-events-none absolute inset-3 grid grid-cols-2 gap-3',

    fill : 'absolute inset-0 origin-left scale-x-0 rounded-3 bg-current ease-glide motion-safe:duration-enter! on:scale-x-100',
    hue  : 'absolute! inset-x-8 bottom-3 h-3 overflow-hidden rounded-3 bg-current/25',

    knob: [
      'absolute top-1/2 size-14 -translate-1/2 rounded-8 bg-link ring-2 ring-raised focus-visible:focus-ring',
      'duration-enter ease-glide data-sweep:motion-safe:transition-all'
    ],

    slid  : 'absolute inset-y-0 left-0 rounded-3 bg-link duration-enter ease-glide data-sweep:motion-safe:transition-all',
    track : 'relative col-span-2 mt-8 mb-4 h-6 cursor-pointer rounded-3 bg-rule',

    choice: 'col-span-1 grid-cols-2 @min-520:col-span-2',

    settings: [
      'grid grid-cols-2 items-center gap-x-16 gap-y-10 border-b border-rule p-10',
      '@min-520:grid-cols-6 @min-520:gap-x-24 @min-520:px-14'
    ],

    span    : 'col-span-1 @min-520:col-span-2',
    surfaces: 'col-span-2 grid-cols-3 @min-520:col-span-4',

    tile: [
      'relative z-1 flex cursor-pointer items-center justify-center rounded-8 px-6 pt-5 pb-9 text-center caps text-quiet',
      'duration-enter ease-glide motion-safe:transition',
      'hover:text-ink data-focus-visible:focus-ring on:text-ink'
    ],

    toggled: 'on:bg-page on:shadow-frame dark:on:elevated-ink/12',

    tails: 'opacity-0 duration-enter ease-glide data-shown:opacity-100 motion-safe:transition-opacity'
  }
})()

/**
 * The parts of the frame under the strip, which holds the coast's map and a
 * gauge's drawing in the one place. The map lays the shore on the sunken sea,
 * each gauge a Celadon pin edged in the plate's ground, the gauge held ringed
 * in ink and the one a reader points at or focuses ringed in the quiet ink,
 * its short name on a raised tag beside it. Each pin's button lets a press
 * through to the map, which takes the pin nearest it, so a pin crowded by its
 * neighbor's button on a narrow map still opens, while the buttons keep the
 * focus and the keys. A back arrow sits in the drawing's corner as a raised
 * tile. The carrier over both holds the held gauge's ring and pin while they
 * travel between the map and the drawing, hidden at rest. Zoomed in, the
 * drawing stands alone, the map faded out.
 */
export const ZOOMED = tv({
  slots: {
    frame  : 'relative grid overflow-hidden rounded-b-8',
    sizer  : 'col-start-1 row-start-1 h-0 self-start',
    map    : 'group absolute inset-0 cursor-pointer data-open:pointer-events-none data-open:opacity-0',
    sheet  : 'block size-full',
    sea    : 'fill-water',
    pin    : 'origin-center fill-celadon-shown stroke-raised stroke-1.5 transform-fill',
    ringed : 'pen-ink stroke-1.5',
    near   : 'pen-quiet stroke-1',
    seat   : 'pointer-events-none absolute size-24 -translate-1/2 rounded-12 focus-visible:focus-ring',
    tag    : [
      'pointer-events-none absolute -translate-y-1/2 rounded-6 bg-raised px-6 py-2 caps whitespace-nowrap text-ink shadow-frame',
      'group-data-open:opacity-0 dark:elevated-ink/12'
    ],
    hint   : 'pointer-events-none absolute top-10 left-12 caps text-quiet group-data-open:opacity-0',
    shown  : [
      'pointer-events-none col-start-1 row-start-1 min-w-0 opacity-0',
      'data-open:pointer-events-auto data-open:opacity-100'
    ],
    carrier: 'pointer-events-none absolute inset-0 size-full opacity-0',
    back   : [
      'absolute top-8 left-8 z-2 flex h-30 cursor-pointer items-center gap-4 rounded-8 bg-page px-8 caps text-ink shadow-frame',
      'duration-hover ease-glide hover:text-link focus-visible:focus-ring motion-safe:transition dark:elevated-ink/12'
    ],
    arrow  : 'size-14 fill-none stroke-current stroke-1.5'
  }
})()
