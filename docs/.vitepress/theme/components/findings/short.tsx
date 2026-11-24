import { WORDS, everyValue }           from '@tidemark/kit/chrome'
import { tv }                          from 'tailwind-variants/lite'
import { type VNode, defineComponent } from 'vue'

import * as records              from '../../../lib/shared/findings/records.ts'
import { WAVES, type Wave }      from '../../../lib/shared/findings/tides.ts'
import { LOOK }                  from '../../shared/drawn.tsx'
import { type Aim, useAim }      from './aim.ts'
import { LargeTarget, besideOf } from './target.tsx'
import { type Tier, hued }       from './tidal.tsx'
import { Tiles }                 from './tiles.tsx'

/**
 * How the figure lays out on each column, in pixels: how many tiles a row
 * takes, the large target's radius, and on a desktop and a tablet how wide a
 * tile stands at least, on a desktop the room either side of the rule and the
 * width right of it, on a tablet the width its words take and the gap between
 * them and its target, and on a phone the room left beside its target and the
 * column its longer rows start at.
 */
const LAID = {
  desk   : { cell: 100, columns: [6, 10], inset: 28, radius: 270, side: 520 },
  phone  : { columns: [3, 4], radius: 300, spare: 8, wide: 420 },
  tablet : { cell: 100, columns: 6, gap: 28, radius: 230, words: 184 }
} as const
/**
 * The columns the waves' list sets its chips and its departures in.
 */
const LISTED = { gridTemplateColumns: 'auto auto auto 1fr' } as const
/**
 * The figure's parts.
 */
const PARTS = tv({
  slots: {
    aside   : 'grid content-start gap-14',
    chip    : 'inline-flex items-center rounded-12 raised-hue/14 px-8 py-1 font-numerals text-12 text-ink '
            + 'haloed-hue/45',
    figure  : 'font-title text-ink tabular-nums',
    head    : 'flex min-h-20 min-w-0 flex-wrap items-baseline justify-between gap-x-12 gap-y-4',
    heading : 'm-0 font-title text-balance text-ink',
    kinds   : 'grid grid-cols-2',
    note    : 'm-0 font-text text-13/1.5 text-pretty text-quiet',
    plate   : 'grid min-w-0 grid-cols-1 content-start gap-10 px-14 py-12',
    record  : 'rounded-12 border border-rule px-8 py-1 caps text-quiet',
    row     : 'col-span-full grid grid-cols-subgrid items-center rounded-12 focus-visible:focus-ring',
    title   : 'm-0 min-w-0 caps text-quiet',
    unit    : 'shrink-0 font-numerals text-13 text-ink uppercase tabular-nums',
    value   : 'text-right font-numerals text-13 tabular-nums',
    waves   : 'grid items-center gap-x-14 gap-y-6',
    worst   : 'grid min-w-0 content-start gap-4 border-t border-rule pt-8'
  },

  variants: {
    tier: {
      desk   : { figure: 'text-32/1.1', heading: 'text-21/1.2', kinds: 'gap-x-18' },
      phone  : { figure: 'text-30/1.1', heading: 'text-18/1.2', kinds: 'gap-x-18' },
      tablet : { figure: 'text-30/1.1', heading: 'text-21/1.2', kinds: 'gap-x-10' }
    }
  }
})()

/**
 * A wave's name as a chip washed in its hue.
 */
const chip = (wave: Wave): VNode => (
  <span class={PARTS.chip()} style={hued(wave)}>{wave}</span>
)

/**
 * The figure across a desktop's column, its tiles beside the target picked.
 */
const desk = (aim: Aim): VNode => {
  const { cell, columns: [least, most], inset, radius, side } = LAID.desk

  const across  = aim.width.value - side - 2 * inset
  const columns = Math.max(least, Math.min(most, Math.floor(across / cell)))
  return (
    <div class='flex items-start gap-x-28'>
      <div class={[PARTS.aside(), 'min-w-0 flex-1']}>
        <Tiles aim={aim} columns={columns} width={across} />
        {howTo()}
      </div>
      <div class={[PARTS.aside(), 'shrink-0 border-l border-rule pl-28']} style={{ width: `${side}px` }}>
        {words(aim)}
        {target(aim, true, radius)}
        {note(aim)}
      </div>
    </div>
  )
}

/**
 * The gauge's name over its town and the length of its record.
 */
const heading = (gauge: records.Gauge, tier: Tier): VNode => (
  <div class='grid min-w-0 gap-4'>
    <p class={PARTS.heading({ tier })}>{gauge.place}</p>
    <p class='m-0 flex flex-wrap items-center gap-8'>
      {gauge.town ? <span class='caps text-quiet'>{gauge.town}</span> : null}
      <span class={PARTS.record()}>{records.daysOf(gauge)}</span>
    </p>
  </div>
)

/**
 * How a reader reads a target.
 */
const howTo = (): VNode => (
  <p class={PARTS.note()}>
    {'NOAA’s constants sit at the corner. Each of the five waves lands as a dot in its own hue, right by '
      + 'the minutes its timing departs from NOAA’s and up by the millimeters its height departs, on a '
      + `square-root scale with rings at ${records.RINGED}, the edge at ${records.REACH}. The departures `
      + 'carry no sign, so every hit falls in this one quarter.'}
  </p>
)

/**
 * The five waves' departures as a list, under a target with no room to name its
 * hits beside it, the highest first.
 */
const listed = ({ height }: records.Gauge, shown: records.Departures): VNode => (
  <div class={PARTS.waves()} style={LISTED}>
    {WAVES.toSorted((one, other) => height[other] - height[one]).map(wave => {
      const [up, across] = records.saidOf(shown, wave)
      return (
        <div class={PARTS.row()} data-entry={wave} data-part='name' tabindex={0}>
          {chip(wave)}
          <span class={[PARTS.value(), 'text-ink']}>{up}</span>
          <span class={[PARTS.value(), 'text-quiet']}>{across}</span>
        </div>
      )
    })}
  </div>
)

/**
 * What the dashed hits beneath the large target show, or how to lay them.
 */
const note = ({ pointed: { value: gauge } }: Aim): VNode => (
  <p aria-live='polite' class={[PARTS.note(), 'min-h-40']} data-part='note'>
    {gauge
      ? `Dashed: ${gauge.place}, ${records.daysOf(gauge)}, beside the picked gauge.`
      : 'Point at a tile to lay its hits here dashed; point at a wave’s name to light it on every tile.'}
  </p>
)

/**
 * The figure down a phone's column, the target picked over its waves' list and
 * its tiles.
 */
const phone = (aim: Aim): VNode => {
  const { large, reach, width: { value: width } }     = aim
  const { columns: [few, many], radius, spare, wide } = LAID.phone
  return (
    <div class='grid gap-14'>
      {words(aim)}
      {target(aim, false, Math.min(radius, width - besideOf(false) - spare))}
      {listed(reach.picked.value, large.shown.value)}
      {howTo()}
      <Tiles aim={aim} columns={width < wide ? few : many} width={width} />
    </div>
  )
}

/**
 * The figure across a tablet's column, the target picked over its tiles.
 */
const tablet = (aim: Aim): VNode => {
  const { cell, columns, gap, radius, words: side } = LAID.tablet
  const { width: { value: width } }                 = aim
  return (
    <div class='grid gap-18'>
      <div class='flex items-start gap-x-28'>
        <div class='shrink-0'>{target(aim, true, Math.min(radius, width - besideOf(true) - gap - side))}</div>
        <div class={[PARTS.aside(), 'min-w-0 flex-1']}>{words(aim)}{note(aim)}</div>
      </div>
      {howTo()}
      <Tiles aim={aim} columns={Math.min(columns, Math.floor(width / cell))} width={width} />
    </div>
  )
}

/**
 * The layout each column takes.
 */
const LAYOUTS: Readonly<Record<Tier, (aim: Aim) => VNode>> = { desk, phone, tablet }

/**
 * The target of the gauge picked, `radius` across.
 */
const target = ({ ghost, large, lighting, reach }: Aim, named: boolean, radius: number): VNode => (
  <LargeTarget
    gauge={reach.picked.value}
    ghost={ghost.value}
    hits={large}
    lighting={lighting}
    named={named}
    radius={radius}
  />
)

/**
 * The words about the gauge picked, its name over its worst departures.
 */
const words = ({ reach: { picked: { value: gauge } }, tier }: Aim): VNode[] =>
  [heading(gauge, tier.value), worst(gauge, tier.value)]

/**
 * The largest departure of each kind at `gauge`, set large over what it
 * measures and the wave it falls on.
 */
const worst = (gauge: records.Gauge, tier: Tier): VNode => (
  <div class={PARTS.kinds({ tier })}>
    {([['height', 'Worst height'], ['minutes', 'Worst timing']] as const).map(([kind, said], at) => {
      const wave          = gauge.worst[kind]
      const [value, unit] = records.saidOf(gauge, wave)[at]!.split(' ')
      return (
        <div class={PARTS.worst()}>
          <span class='flex items-baseline gap-6'>
            <span class={PARTS.figure({ tier })}>{value}</span>
            <span class='font-numerals text-13 text-quiet'>{unit}</span>
          </span>
          <span class='flex flex-wrap items-center gap-8'>
            <span class='caps text-quiet'>{said}</span>
            {chip(wave)}
          </span>
        </div>
      )
    })}
  </div>
)

/**
 * Each low-cost gauge's record as a quarter target, NOAA's constants at its
 * corner and a hit for each constituent, up by its height's departure and right
 * by its timing's, beside the target of the gauge picked drawn large with its
 * hits named, over every value folded shut as a table.
 */
export const ShortRecords = defineComponent({
  name  : 'ShortRecords',
  slots : WORDS,

  setup(_, { slots }) {
    const aim = useAim()
    return () => (
      <div class={LOOK.base()} data-visual='tide-short' ref={aim.box}>
        <div {...aim.lighting.keyed} class={[LOOK.plate(), PARTS.plate()]}>
          <div class={PARTS.head()}>
            <p class={PARTS.title()}>Each gauge’s fit as hits on a quarter target, NOAA’s at the corner</p>
            <span class={PARTS.unit()}>mm up · min across</span>
          </div>
          {LAYOUTS[aim.tier.value](aim)}
        </div>
        {everyValue(slots.default)}
      </div>
    )
  }
})
