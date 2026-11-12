import { Menu, type Offered, leftAt } from '@tidemark/kit/controls'
import { flag }                       from '@tidemark/kit/drawing'
import { tv }                         from 'tailwind-variants/lite'
import type { VNode }                 from 'vue'

import * as network        from '../../../../lib/shared/schedule/network.ts'
import * as schedule       from '../../../../lib/shared/schedule/schedule.ts'
import { arrowOf }         from '../common/arrow.tsx'
import { offered, toneOf } from '../../../shared/places.ts'
import type { Held }       from './picked.tsx'
import type { Reading }    from './reading.ts'

/**
 * The places the menu offers, gathered under how many passes cover them.
 */
const GROUPS        = offered()
/**
 * What the chip shows on the whole network, which no row of the menu lists.
 */
const WHOLE: Offered = {
  hue    : network.PASSES_HUED['--tm-hue'],
  key    : network.NETWORK,
  label  : 'Every gauge',
  mark   : network.pairMark('h-22 w-14'),
  prompt : 'Choose a gauge…'
}

/**
 * The parts of the column beside the map. The menu's chip stands one height
 * across the column, its title and its detail ending in an ellipsis short of
 * the cross that closes a picked place, which pops in ahead of its caret and
 * washes in the place's hue under the pointer, while the place's name lifts
 * in and what stands beneath slides in after it. A pass's row names it and
 * the way it flew, then a bar from the track out to the swath's far edge,
 * hatched across the gap and washed across the swath, with a dot where the
 * place sits, then the distance, washed while a reader points at it, every
 * other row fading while one is pointed at, and a pass leaving the place in
 * its gap takes the muted gray and a broken edge. Over the whole network each
 * place stands as a dot in the hue of its kind under the count of pass
 * numbers over it, barred where NOAA has removed the gauge, plain where no
 * pass covers it, and grown while the map names it.
 */
const PARTS = tv({
  slots: {
    chip  : 'relative justify-self-stretch',
    close : [
      'absolute top-1/2 right-28 z-2 grid size-24 -translate-y-1/2 cursor-pointer place-items-center rounded-pill',
      'text-quiet hover:raised-hue/20 hover:text-ink focus-visible:outline-2',
      'focus-visible:outline-offset-1 focus-visible:outline-link motion-safe:animate-ring-pops',
      'motion-safe:transition-colors motion-safe:duration-hover'
    ],
    cross     : 'size-10 fill-none stroke-current stroke-1.5',
    gathered  : 'grid w-full gap-7 motion-safe:animate-ring-slides',
    gathering : 'grid grid-cols-gathered items-center gap-8',
    gauges    : 'flex flex-wrap gap-4',
    heading   : 'mt-6 mb-2 caps text-quiet',
    km        : 'text-right font-numerals text-11.2/normal text-quiet tabular-nums',
    list      : 'grid w-full gap-2 motion-safe:animate-ring-slides',
    pass      : 'inline-flex items-center gap-5 font-numerals text-11.52/normal font-500',
    set       : 'grid w-full gap-2',
    side      : 'grid min-w-0 content-start justify-items-start gap-10 px-14 py-12',

    arrow : '',
    bar   : [
      'relative h-8 before:absolute before:inset-y-0 before:left-0 before:w-portion before:gapped-muted-shown/60',
      'after:absolute after:inset-y-0 after:right-0 after:left-portion after:border-b-1.5 after:wash-apricot-shown/12'
    ],
    count : 'text-right font-numerals text-12.48/normal font-500 tabular-nums',
    dot   : 'absolute top-1/2 z-1 -mt-3.5 -ml-3.5 size-7 rounded-pill ring-1.5 ring-raised',
    gauge : [
      'size-14 cursor-pointer rounded-pill inset-ring-1.25 tinged-hue/70 focus-visible:outline-2',
      'focus-visible:outline-offset-2 focus-visible:outline-link motion-safe:transition motion-safe:duration-move'
    ],
    row: [
      '-mx-6 grid h-32 cursor-pointer grid-cols-passes items-center gap-8 rounded-6 px-6 text-left focus-visible:outline-2',
      'focus-visible:outline-offset-1 focus-visible:outline-link motion-safe:transition motion-safe:duration-hover'
    ]
  },

  variants: {
    dim: { true: { row: 'opacity-35' } },

    covers: {
      false : { arrow: 'fill-muted-shown', bar: 'after:border-dashed after:border-muted-shown', dot: 'bg-muted-shown' },
      true  : { arrow: 'fill-apricot-shown', bar: 'after:border-apricot-shown', dot: 'bg-apricot-shown' }
    },

    near : { false: { gauge: 'hover:scale-130' }, true: { gauge: 'scale-130' } },
    none : { false: { count: 'text-apricot-text' }, true: { count: 'text-quiet' } },

    shade: {
      cover    : { row: 'hover:raised-apricot-shown/11' },
      gap      : { row: 'hover:raised-muted-shown/12' },
      hotcover : { row: 'raised-apricot-shown/11' },
      hotgap   : { row: 'raised-muted-shown/12' }
    },

    tinted: {
      empty   : { gauge: 'bg-raised hover:raised-hue/55' },
      held    : { gauge: 'raised-hue/22 hover:raised-hue/55' },
      near    : { gauge: 'raised-hue/55' },
      retired : { gauge: 'barred-hue/30 hover:raised-hue/55 hover:bg-none' }
    }
  }
})()

/**
 * The menu's chip beside a cross that closes a picked place back to the whole
 * network, standing inside the chip's right end ahead of its caret.
 */
const chipped = (reading: Reading): VNode => (
  <div class={PARTS.chip()}>
    <Menu
      dressed={{
        chip   : 'h-48.6',
        detail : 'truncate',
        name   : reading.held.value ? 'mr-26 min-w-0 motion-safe:animate-ring-lifts' : 'min-w-0 motion-safe:animate-ring-lifts',
        title  : 'truncate'
      }}
      groups={GROUPS}
      label='pick another gauge'
      onPreview={reading.preview}
      onUpdate:picked={reading.pick}
      picked={reading.station.value}
      unpicked={WHOLE}
    />
    {reading.held.value
      ? (
        <button
          aria-label={`Close ${reading.held.value.picked.title}, back to every gauge`}
          class={PARTS.close()}
          data-close=''
          onClick={() => { reading.pick(network.NETWORK) }}
          type='button'
        >
          <svg aria-hidden='true' class={PARTS.cross()} viewBox='0 0 10 10'>
            <path d='M2 2l6 6M8 2 2 8' stroke-linecap='round' />
          </svg>
        </button>
      )
      : null}
  </div>
)

/**
 * One gathering of places under the count of pass numbers that cover each, a
 * dot for each in the hue of its kind, which names the place on the map while
 * a reader points at it or holds focus on it and picks the place when pressed.
 */
function gathering(group: schedule.Gathered, reading: Reading): VNode {
  const count = group.places[0]!.numbers.length
  const dot   = (place: schedule.Place): VNode => {
    const near    = place.station === reading.hovered.value
    const retired = place.kind === 'retired'
    return (
      <button
        aria-label={`${place.name}, ${schedule.passesPerCycle(place)}`}
        class={PARTS.gauge({ near, tinted: near ? 'near' : count === 0 ? 'empty' : retired ? 'retired' : 'held' })}
        data-gauge=''
        data-near={flag(near)}
        data-retired={flag(retired)}
        onBlur={() => { reading.hover() }}
        onClick={() => { reading.pick(place.station) }}
        onFocus={() => { reading.hover(place.station) }}
        onPointerenter={() => { reading.hover(place.station) }}
        onPointerleave={() => { reading.hover() }}
        style={toneOf(place)}
        type='button'
      />
    )
  }
  return (
    <div aria-label={group.label} class={PARTS.gathering()} data-gathering='' data-none={flag(count === 0)} role='group'>
      <span aria-hidden='true' class={PARTS.count({ none: count === 0 })}>{String(count)}</span>
      <span class={PARTS.gauges()}>{group.places.map(dot)}</span>
    </div>
  )
}

/**
 * Every place gathered under how many pass numbers cover it, the most first.
 */
const gathered = (reading: Reading): VNode => (
  <div class={PARTS.gathered()} data-gathered='' key={network.NETWORK}>
    <span aria-hidden='true' class={PARTS.heading()} data-heading=''>Pass numbers over each gauge</span>
    {schedule.gathered().map(group => gathering(group, reading))}
  </div>
)

/**
 * The words a list row reads under, naming the pass, the way it flew, and how
 * far its track runs from the gauge and on which side.
 */
function heard(pass: schedule.Pass, side: schedule.Side): string {
  const way = schedule.northbound(pass) ? 'northbound' : 'southbound'
  const gap = schedule.covering(side) ? '' : ', in the gap'
  return `Pass ${pass.number}, ${way}, its track ${schedule.kilometers(side)} km from the gauge, `
       + `which sits to its ${schedule.sideOf(side)}${gap}`
}

/**
 * Every pass whose track runs within 60 km of the picked place, each as a row
 * naming the pass and the way it flew, a bar from the track out to the
 * swath's edge with the gap hatched and a dot where the place sits, and the
 * distance. The passes covering the place come first and those leaving it in
 * the gap after them, each set under its own heading.
 */
function sides(held: Held, focus: (pass?: number) => void): VNode {
  const row = (side: schedule.Side): VNode => {
    const pass   = schedule.PASSES.get(side.pass_number)!
    const at     = Math.abs(side.cross_track_distance) / schedule.SWATH.outer
    const covers = schedule.covering(side)
    const hot    = held.focused === pass.number
    return (
      <button
        aria-label={heard(pass, side)}
        class={PARTS.row({ dim: held.focused !== undefined && !hot, shade: `${hot ? 'hot' : ''}${covers ? 'cover' : 'gap'}` })}
        data-gap={flag(!covers)}
        data-hot={flag(hot)}
        data-pass={pass.number}
        onBlur={() => { focus() }}
        onClick={() => { focus(pass.number) }}
        onFocus={() => { focus(pass.number) }}
        onPointerenter={() => { focus(pass.number) }}
        onPointerleave={() => { focus() }}
        type='button'
      >
        <span class={PARTS.pass()}>{String(pass.number)}{arrowOf(pass, PARTS.arrow({ covers }))}</span>
        <span class={PARTS.bar({ covers })}><i class={PARTS.dot({ covers })} style={{ left: leftAt(at) }} /></span>
        <span class={PARTS.km()}>{`${schedule.kilometers(side)} km`}</span>
      </button>
    )
  }
  const set = (label: string, rows: readonly schedule.Side[]): VNode | null => rows.length === 0
    ? null
    : (
      <div aria-label={label} class={PARTS.set()} role='group'>
        <span aria-hidden='true' class={PARTS.heading()} data-heading=''>{label}</span>
        {rows.map(row)}
      </div>
    )
  return (
    <div
      class={PARTS.list()}
      data-focus={flag(held.focused !== undefined)}
      key={held.picked.station}
      style={{ '--tm-portion': leftAt(schedule.SWATH.inner / schedule.SWATH.outer) }}
    >
      {set('Covered by', held.picked.sides.filter(side => schedule.covering(side)))}
      {set('In the gap of', held.picked.sides.filter(side => !schedule.covering(side)))}
    </div>
  )
}

/**
 * The column beside the map, the menu's chip over the passes near the picked
 * place, or over every place gathered by the passes that cover it while the
 * map shows the whole network.
 */
export const side = (reading: Reading): VNode => (
  <div class={PARTS.side()} data-column=''>
    {chipped(reading)}
    {reading.held.value ? sides(reading.held.value, reading.focus) : gathered(reading)}
  </div>
)
