import { withBase }                            from 'vitepress'
import { type VNode, defineAsyncComponent, h } from 'vue'

import { besides }      from '../../lib/config/sources.ts'
import type { Opening } from '../../lib/shared/content-schemas.ts'
import { tone }         from '../../lib/shared/paint.ts'
import { CoastMap }     from './coast-map.ts'

type Letter = (typeof TERMS)[number]['letter']

/**
 * The analysis graph, loaded only on the page that draws it, since its layout
 * carries dagre.
 */
const AnalysisGraph = defineAsyncComponent(async () => (await import('./analysis-graph.ts')).AnalysisGraph)
const DRAWN: Record<Opening, (at?: string) => VNode> = {
  coast      : () => h(CoastMap),
  graph      : () => h(AnalysisGraph),
  identity   : identity,
  sources    : sources,
  'two-ways' : twoWays
}
/**
 * The three lengths the comparison rests on, and which instrument supplies each
 * one.
 */
const TERMS = [
  { letter: 'z', says: 'The elevation of the sensor',    who: 'nobody measures' },
  { letter: 'h', says: 'The height of the water',        who: 'the satellite reads' },
  { letter: 'd', says: 'The distance down to the water', who: 'the gauge reads' }
] as const
const WAYS = [
  {
    says  : 'A new gauge reads the water from its first hour, yet none of its readings reach a forecast '
          + 'until a crew surveys the sensor’s elevation with high-precision equipment, one site at a '
          + 'time.',
    side  : 'now',
    title : 'A crew, when one can come',
    when  : 'Today'
  },
  {
    says  : 'SWOT crosses the same coast on a fixed repeat whether anyone schedules it or not, and '
          + 'every pass over a gauge reads the same water from orbit, so enough passes may settle the '
          + 'sensor’s elevation within the five centimeters a survey is designed to hold.',
    side  : 'asks',
    title : 'A satellite, every 21 days',
    when  : 'This project asks'
  }
] as const

function identity(): VNode {
  return h('div', { class: 'tr tm-opening tm-identity' }, [
    h('p', { 'aria-label': 'z equals h plus d', class: 'tm-sum', role: 'img' }, [
      term('z'), h('span', { class: 'tm-sum-op' }, '='),
      term('h'), h('span', { class: 'tm-sum-op' }, '+'),
      term('d')
    ]),
    h('div', { class: 'tm-terms' }, TERMS.map(({ letter, says, who }) => h('div', {}, [
      h('div', { class: ['tm-terms-letter', tone(letter)] }, letter),
      h('div', { class: 'tm-terms-says' }, says),
      h('div', { class: 'tm-caps tm-terms-who' }, who)
    ]))),
    h('p', { class: 'tm-sum-said' }, [
      'Only one of the three has to be surveyed. A gauge reports ',
      term('d'),
      ' from the day it is installed and a satellite pass supplies ',
      term('h'),
      ', which leaves ',
      term('z'),
      ' as the one length this page is about.'
    ])
  ])
}

/**
 * A way into each page that takes one source in full, other than the page it is
 * drawn under, numbered as the drawing and the table number them, so a reader
 * who has met the figure already knows what each number stands for.
 */
function sources(at?: string): VNode {
  return h('div', { class: 'tm-sources' }, besides(at).map(source =>
    h('a', { class: 'tm-source', href: withBase(source.page) }, [
      h('span', { class: 'tm-caps tm-source-number' }, String(source.number).padStart(2, '0')),
      h('span', { class: 'tm-source-title' }, source.title),
      h('p', {}, source.says)
    ])))
}

const term = (letter: Letter): VNode => h('i', { class: ['tm-sum-term', tone(letter)] }, letter)

function twoWays(): VNode {
  return h('div', { class: 'tm-opening tm-two-ways' }, [
    h('p', { class: 'tm-ask' }, 'Two ways to establish an elevation.'),
    h('div', { class: 'tm-ways' }, WAYS.map(way => h('div', { class: `tm-way tm-way-${way.side}` }, [
      h('span', { class: 'tm-caps tm-way-when' }, way.when),
      h('span', { class: 'tm-way-title' }, way.title),
      h('p', {}, way.says)
    ])))
  ])
}

/**
 * The drawing a page opens or closes on.
 *
 * Args:
 *   named : The drawing the page's frontmatter names, which is absent on most
 *     pages.
 *   at    : Which page it is being drawn under, which the rail of sources reads
 *     so it never leads back to the page a reader is already on.
 */
export const opening = (named: unknown, at?: string): VNode | null =>
  typeof named === 'string' && Object.hasOwn(DRAWN, named) ? DRAWN[named as Opening](at) : null
