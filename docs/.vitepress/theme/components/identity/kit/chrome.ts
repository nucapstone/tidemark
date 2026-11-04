import { Card, Intent, Lighting, Reach, everyValue, inline, keyTiles, markKey, usePinned, vFit }   from '@tidemark/kit/chrome'
import { PAUSES }                                                                                  from '@tidemark/kit/drawing'
import { type VNode, defineComponent, h, inject, mergeProps, ref, useTemplateRef, withDirectives } from 'vue'

import { CATALOG }                                                                          from '../../../../lib/shared/catalog/schemas.ts'
import * as coast                                                                           from '../../../../lib/shared/gauges/map/coast.ts'
import * as gauges                                                                          from '../../../../lib/shared/gauges/map/stations.ts'
import * as palette                                                                         from '../../../../lib/shared/identity/palette.ts'
import { gaugeMarks }                                                                       from '../../../shared/gauges.ts'
import { HUES, MARKING, PARTS, PLACED, type Placed, type Scened, plated, swatch, useParts } from './parts.ts'

const STANDINGS = ['anchor', 'target'] as const

/**
 * The hue a standing's tile and card take, Celadon for an anchor and Apricot
 * for a target, as the Station Catalog declares them.
 */
const hueOf = (standing: string): string => CATALOG.hues.standing[`${standing === 'anchor'}`]

type Hue = (typeof HUES)[number]

/**
 * The words under the chrome's plate, longest first, of which the foot sets
 * the longest that fits.
 */
const READINGS = [
  `${gauges.STATIONS.length} gauges at ${PLACED.length} places along the Maine coast`,
  `${gauges.STATIONS.length} gauges along the Maine coast`,
  `${gauges.STATIONS.length} gauges`
]

/**
 * The key in tiles telling the two standings apart, lit at the standing a
 * reader reaches for.
 */
const standings = (lit?: string): VNode => h('figure', { class: 'tm-keyed m-0', style: { '--tm-keyed-joins': STANDINGS.length } }, [
  keyTiles(STANDINGS.map(standing => ({
    drawn : coast.keyMark(standing),
    entry : standing,
    hue   : hueOf(standing),
    name  : h('span', {}, gauges.nameOf(standing)),
    told  : `${gauges.STANDING[standing].split('. ')[0]!.replace(/\.$/u, '')}.`
  })), lit)
])

/**
 * The table of every mark beside how many gauges take it, folded shut
 * beneath what stands over it.
 */
const folded = (): VNode | null => everyValue(() => [h('table', [
  h('thead', h('tr', [h('th', 'Mark'), h('th', 'Gauges')])),
  h('tbody', gauges.KEY.map(one => h('tr', [
    h('td', one.name),
    h('td', gauges.STATIONS.filter(station => coast.kindOf([station]) === one.mark).length)
  ])))
])])

/**
 * The card a gauge reached for opens, naming its standing, its place, and its
 * station.
 */
const carded = (card: Card<Placed>): VNode => card.shown(held => h('div', mergeProps(card.seated, card.kept, {
  style: { '--tm-card-hue': hueOf(gauges.toneOf(held.kind)) }
}), [
  h('p', { class: 'tm-caps tm-card-band m-0 px-12 pt-8 pb-6' }, `${gauges.nameOf(held.kind)} gauge`),
  h('p', { class: 'm-0 px-12 pt-8 pb-6 text-16' }, held.site[0]!.name),
  h('p', { class: 'tm-card-well m-0 px-12 py-8' }, [h('code', held.site[0]!.station)])
]))

/**
 * The coast with a pin for each place a gauge stands, each opening `card` and
 * reaching `reach` as a reader points at or focuses it, dimmed where the key
 * lights the other standing.
 */
function pinned(card: Card<Placed>, reach: Reach<Placed>, lit?: string): VNode {
  const opening = (one: Placed) => (event: Event): void => {
    reach.hold(one)
    card.open(one, event.currentTarget as SVGElement)
  }
  const closing = (): void => {
    reach.release()
    card.release()
  }
  return plated({ 'aria-label': `The Maine coast with ${PLACED.length} places a gauge stands`, 'role': 'group' }, PLACED.map(one => h('g', {
      'aria-label'     : one.site[0]!.name,
      'class'          : ['outline-none motion-safe:transition-opacity', lit === undefined || gauges.standingOf(one.site[0]!) === lit ? 'opacity-100' : 'opacity-25'],
      'innerHTML'      : one.mark,
      'onBlur'         : closing,
      'onClick'        : () => { reach.picked.value = one },
      'onFocus'        : opening(one),
      'onPointerenter' : opening(one),
      'onPointerleave' : closing,
      'tabindex'       : 0
    })))
}

/**
 * A strip pinned under the site's bars while the block holding it scrolls
 * past them, saying which it is doing.
 */
const Strip = defineComponent({
  setup() {
    const strip   = ref<HTMLElement>()
    const held    = usePinned(strip)
    const marking = inject(MARKING, () => false)
    return () => h('div', {
      'class'      : ['sticky z-10 flex items-center justify-between gap-10 rounded-6 bg-elevated px-12 py-6 shadow-lift', { 'ring-1 ring-link': marking('pinned') }],
      'data-piece' : 'pinned',
      'ref'        : strip,
      'style'      : { top: `${held.top.value}px` }
    }, [
      h('span', { class: PARTS.caps() }, 'The plate'),
      h('span', { class: 'text-13 text-quiet' }, held.stuck.value ? 'Pinned under the bars' : 'Scrolling with the page')
    ])
  }
})

/**
 * A stamp shut until a mouse rests on it, a press lands on it, or the
 * keyboard's focus reaches it, over the words it opens on.
 */
const Stamp = defineComponent({
  setup() {
    const intent = new Intent(useTemplateRef<HTMLElement>('root'))
    return () => h('div', { ...intent.handlers, class: PARTS.well(), ref: 'root' }, [
      h('button', { 'aria-expanded': intent.on.value, 'class': PARTS.turn(), 'onClick': intent.press, 'type': 'button' }, 'The stamp'),
      h('p', { class: PARTS.said(), hidden: !intent.on.value }, 'Drawn from the commit the page was built at')
    ])
  }
})

/**
 * What every piece of chrome dresses one plate in: a strip pinned under the
 * site's bars, a card opening on each gauge a reader reaches for, a key naming
 * the marks in the plate's corner, a foot set to the longest wording that
 * fits, the gauge reached ahead of the one picked, a line whose backticks mark
 * code, a stamp opening once a reader rests on it, a key in tiles lighting the
 * gauges of the standing a reader points at, and the table it all stands over
 * folded shut beneath.
 */
const Chrome = defineComponent({
  setup() {
    const part     = useParts()
    const card     = new Card<Placed>(PAUSES.station)
    const lighting = new Lighting(STANDINGS)
    const reach    = new Reach(ref(PLACED[0]!))
    card.marking()
    return () => h('div', mergeProps(lighting.keyed, { class: 'grid gap-20' }), [h(Strip), h('div', { class: PARTS.scene() }, [
      h('div', { class: [PARTS.plate(), PARTS.full()] }, [
        part('card', pinned(card, reach, lighting.lit.value)),
        h('div', { class: 'absolute right-10 bottom-10' }, part('mark-key', markKey('static', gaugeMarks())))
      ]),
      part('fit', withDirectives(h('p', { class: 'm-0 truncate text-14 text-quiet' }), [[vFit, { last: true, readings: READINGS }]])),
      part('reach', h('p', { class: 'm-0 text-14' }, [h('span', { class: PARTS.caps() }, 'Reached '), reach.shown.value.site[0]!.name])),
      part('inline', h('p', { class: 'm-0 text-14' }, inline('Each pin is drawn by `coast.markAt` in the class `gaugeMarks` names.')), PARTS.full()),
      part('intent', h(Stamp)),
      part('key-tiles', standings(lighting.lit.value), PARTS.full()),
      part('every-value', folded(), PARTS.full()),
      carded(card)
    ])])
  }
})

const WORDINGS = ['Every gauge along the Maine coast', 'Every gauge', 'Gauges']

export const CHROME: Scened = {
  scene    : Chrome,
  examples : {
    'card': {
      'On a Mark': defineComponent({
        setup() {
          const card  = new Card<Placed>(PAUSES.station)
          const reach = new Reach(ref(PLACED[0]!))
          card.marking()
          return () => h('div', { class: 'relative' }, [pinned(card, reach), carded(card)])
        }
      })
    },
    'every-value' : { 'A Table Folded': defineComponent({ setup: () => folded }) },
    'fit'         : {
      'Two Widths': defineComponent({
        setup: () => () => h('div', { class: PARTS.well() }, ['w-full', 'w-1/2'].map(width =>
          withDirectives(h('p', { class: ['m-0 min-w-0 truncate rounded-6 border-1 border-dashed border-rule px-10 py-6 text-14', width] }), [[vFit, { last: true, readings: WORDINGS }]])))
      })
    },
    'inline'    : { 'A Step\'s Line': defineComponent({ setup: () => () => h('p', { class: PARTS.said() }, inline('Reads `config.radius` and writes `matches.parquet`.')) }) },
    'intent'    : { 'A Visual\'s Stamp': Stamp },
    'key-tiles' : {
      'The Data Key': defineComponent({
        setup() {
          const lighting = new Lighting(STANDINGS)
          return () => h('div', lighting.keyed, [standings(lighting.lit.value)])
        }
      })
    },
    'mark-key': {
      'Gauge Marks': defineComponent({
        setup: () => () => h('div', { class: 'relative h-full min-h-28 rounded-6 bg-sunken p-10' }, [markKey('absolute right-10 bottom-10', gaugeMarks())])
      })
    },
    'pinned' : { 'Under the Bars': Strip },
    'reach'  : {
      'Picked and Reached': defineComponent({
        setup() {
          const reach = new Reach(ref<Hue>(HUES[0]))
          return () => h('div', { class: PARTS.well() }, [
            h('div', { class: PARTS.row() }, HUES.map(hue => h('button', mergeProps(reach.marks(hue), {
              'aria-label' : palette.NAMES[hue],
              'class'      : [PARTS.tile(), 'aria-pressed:ring-2 aria-pressed:ring-link']
            }), [swatch(hue)]))),
            h('p', { class: PARTS.said() }, [h('span', { class: PARTS.caps() }, 'Shown '), palette.NAMES[reach.shown.value]])
          ])
        }
      })
    }
  }
}
