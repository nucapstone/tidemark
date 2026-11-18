import { fixed, flag } from '@tidemark/kit/drawing'
import { tv }          from 'tailwind-variants/lite'
import { type PropType, type SlotsType, type VNode, defineComponent } from 'vue'

import { KEPT }           from '../../../lib/shared/data/holdings.ts'
import { CHAINS, CLONE, type Chain, SIDED, type Stamped, sideOf } from '../../../lib/shared/data/clone.ts'
import { INSIDE, SCENES } from '../../../lib/shared/data/drawings.ts'
import { iconed }         from '../../shared/glyph.tsx'
import { cards }          from './cards.tsx'
import { Wiring }         from './wiring.ts'

/**
 * The parts of the clone. Each side's instrument stands over the services it
 * publishes to, a side with four standing them in an arc on a wide column, two
 * over two, the lower pair drawn apart so the wires from the upper pair run
 * down between them. The clone below holds a tile for each place, each side's
 * under its instrument either side of a narrow gutter, in a column on a phone.
 * A tile holds its well over its name and its stamp, the well washed in the
 * side's hue with what the place holds drawn inside it, which a fresh clone
 * empties out of a place a fetch fills, leaving the well ringed in dashes and
 * saying it is blank, and a place partway unpacked fills from the left over a
 * bar. A tile lit by what a reader reaches washes in its side's hue while the
 * rest dim their contents, and the card beneath carries that hue along its top
 * edge, under the tile. A column narrower than a wide window's sets each name
 * and chip a size down, holding a name to two lines and the chips to one row.
 */
const PARTS = tv({
  slots: {
    bead   : 'fill-hue opacity-0 motion-safe:animate-wire-bead',
    blank  : 'px-8 text-center text-13/1.35 text-quiet italic',
    chips  : 'm-0 mt-28 flex flex-wrap items-center justify-center gap-8 @max-600:gap-4',
    drawn  : '*:h-49 *:w-104 *:max-w-full @max-600:*:h-45 @max-600:*:w-96',
    figure : 'tr @container mx-0 mt-32 mb-12',
    glyph  : 'size-13 flex-none pen-hue stroke-1.25',
    hollow : 'relative mt-14',
    known  : 'font-text text-14 text-quiet',
    lights : 'stroke-2.25',
    part   : 'pointer-events-none absolute inset-x-0 bottom-0 h-3 origin-left rounded-b-4 bg-hue/70',
    scene  : 'w-full *:h-auto *:w-full *:overflow-hidden *:rounded-13 *:border *:border-rule *:bg-raised',
    shelf  : 'relative rounded-16 border border-rule raised-link/4 px-18 pt-18 pb-12 @max-600:p-12',
    side   : 'm-0 mb-6 grid gap-3 font-title text-19.5/1.2 text-hue-text',
    stage  : 'relative grid gap-66 @max-600:gap-46',
    stamp  : 'tm-stamp whitespace-nowrap text-hue-text tabular-nums',
    top    : 'grid content-start justify-items-center gap-10 text-center',
    tops   : 'grid grid-cols-2 items-start gap-32 @max-600:gap-14',
    wire   : 'pen-hue motion-safe:transition-opacity motion-safe:duration-fade',
    wires  : 'pointer-events-none absolute inset-0 z-2 size-full overflow-visible',

    chip: [
      'relative z-3 inline-flex cursor-pointer items-center gap-6 rounded-pill border border-rule bg-raised py-5 pr-12',
      'pl-10 text-13.5 font-600 aria-pressed:border-hue aria-pressed:raised-hue-base/20 motion-safe:transition',
      'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-link motion-safe:duration-fade',
      'data-dim:opacity-45 @max-660:gap-5 @max-660:py-4 @max-660:pr-10 @max-660:pl-8 @max-660:text-13',
      '@max-600:px-8 @max-600:py-3 @max-600:text-12'
    ],

    edge: [
      'absolute top-0 z-2 h-3 rounded-b-2 bg-hue motion-safe:transition-all motion-safe:duration-settle',
      'data-off:opacity-0'
    ],

    port: [
      'fill-raised stroke-hue stroke-1.5 motion-safe:transition-opacity motion-safe:duration-fade',
      'data-off:opacity-16'
    ],

    tile: [
      'relative z-3 flex cursor-pointer flex-col rounded-12 border border-rule bg-raised p-8 text-left',
      'before:absolute before:inset-0 before:-z-1 before:rounded-12 before:wash-hue/9 before:opacity-0',
      'motion-safe:transition-colors motion-safe:duration-fade motion-safe:before:transition-opacity',
      'focus-visible:outline-2 focus-visible:outline-offset-3 motion-safe:before:duration-fade',
      'focus-visible:outline-link data-dim:*:opacity-45 data-empty:border-dashed data-empty:bg-transparent',
      'data-lit:edge-hue/60 data-lit:before:opacity-100'
    ],

    tiles: [
      'grid grid-cols-shelf gap-14 @max-600:grid-flow-col @max-600:grid-cols-2 @max-600:grid-rows-2',
      '@max-600:gap-10'
    ],

    title: [
      'min-h-40 font-title text-16 leading-20 font-400 text-balance text-ink',
      '@max-660:min-h-38 @max-660:text-15 @max-660:leading-19'
    ],

    well: [
      'relative grid h-64 flex-none place-items-center rounded-4 outline-1 -outline-offset-1 outline-dashed',
      '*:col-start-1 *:row-start-1 motion-safe:transition-colors motion-safe:duration-fade @max-600:h-56',
      'motion-safe:*:transition-opacity motion-safe:*:duration-fade'
    ],

    words: [
      'grid content-start justify-items-start gap-8 px-6 pt-10 pb-4 motion-safe:transition-opacity',
      'motion-safe:duration-fade'
    ]
  },

  variants: {
    arc: {
      false : {},
      true  : {
        chips: [
          '@min-600:grid @min-600:grid-cols-paired @min-600:justify-center @min-600:justify-items-center',
          '@min-600:gap-x-8 @min-600:gap-y-10'
        ]
      }
    },

    dash: {
      fetching  : { wire: 'dash-fetching' },
      none      : {},
      unfetched : { wire: 'dash-unfetched' },
      whole     : { wire: 'dash-whole' }
    },

    empty: {
      false : { blank: 'opacity-0', well: 'sunken-hue/6 outline-transparent' },
      true  : { drawn: 'opacity-0', well: 'ruled-hue/50' }
    },

    fade: {
      dim    : { wire: 'opacity-12' },
      full   : { wire: 'opacity-100' },
      gap    : { wire: 'opacity-30' },
      hidden : { wire: 'opacity-0' },
      rest   : { wire: 'opacity-38' }
    },

    motion: {
      flow : { wire: 'motion-safe:animate-wire-flow' },
      none : {},
      pen  : { wire: 'motion-safe:animate-wire-pen' }
    },

    seat: {
      left  : { chip: '@min-600:-left-12 @min-600:-translate-x-1/2' },
      none  : {},
      right : { chip: '@min-600:left-12 @min-600:translate-x-1/2' }
    },

    wide: {
      false : { wire: 'stroke-1.3' },
      true  : { wire: 'stroke-2.4' }
    }
  }
})

/**
 * The classes a service chip's icon takes, a server in its side's hue.
 */
const GLYPHED = { icon: PARTS().glyph(), lights: PARTS().lights() }

/**
 * Where an arc of four services seats each chip, the lower pair drawn apart.
 */
const SEATS = ['none', 'none', 'left', 'right'] as const

/**
 * The wires drawn over the stage, quiet at rest, where a path a reader
 * reaches is drawn in full with a bead running down it from the instrument,
 * so a reader sees which way the data travels.
 */
const drawing = (wiring: Wiring): VNode => (
  <svg aria-hidden='true' class={PARTS().wires()} stroke-linecap='round'>
    {wiring.wires.value.flatMap(wire => {
      const lit   = wiring.lit(wire)
      const sided = SIDED[wire.side]!
      return [
        <path
          class={PARTS(wiring.look(wire)).wire()}
          d={wire.d}
          data-filling={flag(wiring.filling.value.has(wire.kind))}
          key={`${wire.id}-${lit ? wiring.shown.value : ''}`}
          pathLength={1}
          {...sided}
        />,
        lit && !KEPT.has(wire.from)
          ? <circle class={PARTS().bead()} key={`${wire.id}-bead-${wiring.shown.value}`} r={3.2} {...sided} style={{ ...sided.style, offsetPath: `path('${wire.d}')` }} />
          : null,
        wire.port
          ? <circle class={PARTS().port()} cx={wire.port[0]} cy={wire.port[1] - 1} data-off={flag(wiring.dimming.value && !lit)} key={`${wire.id}-port`} r={3.6} {...sided} />
          : null
      ]
    })}
  </svg>
)

/**
 * The hue along the card's top edge, under the place it describes.
 */
function edge(wiring: Wiring): VNode | null {
  if (!wiring.bridge.value) return null
  const sided = SIDED[sideOf(wiring.shown.value)]!
  return (
    <span
      aria-hidden='true'
      class={PARTS().edge()}
      data-off={KEPT.has(wiring.shown.value) ? undefined : ''}
      data-side={sided['data-side']}
      style={{ ...sided.style, left: `${wiring.bridge.value[0]}px`, width: `${wiring.bridge.value[1]}px` }}
    />
  )
}

/**
 * The tiles of every place the clone keeps its data in, each side's under its
 * instrument, the satellite's first standing past the gutter on a wide column.
 * Each tile holds the drawing of what it holds in a well, which a fresh clone
 * empties out of a place a fetch fills and an unpack fills to its share, beside
 * its name and its stamp, from `stamped` or the share unpacked.
 */
const tiles = (wiring: Wiring, stamped: Stamped): VNode => (
  <div class={PARTS().tiles()} data-tiles=''>
    {CHAINS.flatMap(chain => chain.holdings.map((holding, index) => {
      const share = wiring.share(holding.key)
      const empty = wiring.empty(holding.key)
      const part  = wiring.partway(holding.key)
      const clip  = part ? { clipPath: `inset(0 ${fixed((1 - share) * 100, 1)}% 0 0)` } : undefined
      const bar   = { transform: `scaleX(${fixed(share, 3)})` }
      const parts = PARTS({ empty })
      const stamp = part ? `${Math.round(share * 100)}% unpacked` : stamped[`${holding.ships}`]
      return (
        <button
          {...wiring.reach(holding.key)}
          class={[parts.tile(), { '@min-600:col-start-4': chain.side === 'satellite' && index === 0 }]}
          data-empty={flag(empty)}
          data-lit={flag(wiring.shown.value === holding.key)}
          {...SIDED[holding.side]}
        >
          <span class={parts.well()} data-well=''>
            <span aria-hidden='true' class={parts.drawn()} innerHTML={INSIDE[holding.key]} style={clip} />
            {part ? <span aria-hidden='true' class={parts.part()} style={bar} /> : null}
            <span aria-hidden={!empty} class={parts.blank()}>{CLONE.blank}</span>
          </span>
          <span class={parts.words()}>
            <span class={parts.title()}>{holding.name}</span>
            <span class={parts.stamp()}>{stamp}</span>
          </span>
        </button>
      )
    }))}
  </div>
)

/**
 * One side's instrument over the services it publishes to, each a chip a
 * reader reaches, a side with four standing them in an arc.
 */
function top(chain: Chain, wiring: Wiring): VNode {
  const arc = chain.publishers.length === SEATS.length
  return (
    <div class={PARTS().top()} {...SIDED[chain.side]}>
      <p class={PARTS().side()}>{chain.title}<span class={PARTS().known()}>{chain.measured}</span></p>
      <div class={PARTS().scene()} data-instrument={chain.side} innerHTML={SCENES[chain.side]} />
      <p class={PARTS({ arc }).chips()} data-chips={chain.side}>
        {chain.publishers.map((publisher, index) => (
          <button class={PARTS({ seat: arc ? SEATS[index] : 'none' }).chip()} {...wiring.reach(publisher.key)}>
            {iconed('server', GLYPHED)}{publisher.key}
          </button>
        ))}
      </p>
    </div>
  )
}

/**
 * A fresh clone as the Data overview draws it: the two instruments with the
 * services each publishes to, the places a clone holds its data in wired up
 * from those services, and the card sunk into the clone beneath the place or
 * the service a reader reaches, under whatever the figure sets at the clone's
 * foot. `shares` says how much of each place a fetch fills the clone holds
 * now, from none to whole, and a place an unpack is filling, or the clone
 * comes to hold, runs its wires full under the stamp `stamped` gives it.
 */
export const Shelf = defineComponent({
  name  : 'Shelf',
  props : {
    blocks  : { required: true, type: Object as PropType<Readonly<Record<string, string>>> },
    shares  : { required: true, type: Object as PropType<Readonly<Record<string, number>>> },
    stamped : { default: () => CLONE.stamped, type: Object as PropType<Stamped> }
  },
  slots : Object as SlotsType<{ default: () => VNode[] }>,

  setup(props, { slots }) {
    const wiring = new Wiring(() => props.shares)
    return () => (
      <figure class={PARTS().figure()}>
        <div class={PARTS().stage()} ref={wiring.stage}>
          {drawing(wiring)}
          <div class={PARTS().tops()}>{CHAINS.map(chain => top(chain, wiring))}</div>
          <div class={PARTS().shelf()} data-shelf=''>
            {tiles(wiring, props.stamped)}
            <div class={PARTS().hollow()}>{edge(wiring)}{cards(wiring.shown.value, props.blocks)}</div>
            {slots.default()}
          </div>
        </div>
      </figure>
    )
  }
})
