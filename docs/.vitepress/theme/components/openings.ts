import { withBase }      from 'vitepress'
import { type VNode, h } from 'vue'

import type { Opening }      from '../../lib/config/openings.ts'
import { besides, numbered } from '../../lib/config/sources.ts'
import { AnalysisGraph }     from './analysis-graph.ts'
import { CoastMap }          from './coast-map.ts'

/** The two ways the elevation of a sensor can be established, which is what the splash turns on. */
const WAYS = [
  {
    says  : 'A survey establishes the sensor’s elevation with high-precision equipment, and a new '
          + 'gauge reports nothing a forecaster can use until one has been scheduled and carried '
          + 'out.',
    side  : 'now',
    title : 'A crew, on site',
    when  : 'Today'
  },
  {
    says  : 'Every pass over an existing gauge is a second reading of the same water surface, and '
          + 'enough of them may settle on the elevation a survey would have established.',
    side  : 'asks',
    title : 'A satellite, overhead',
    when  : 'This project asks'
  }
] as const

/**
 * The three lengths the comparison rests on, and which instrument supplies
 * each one. Each term takes the tone of whatever supplies it, which is the
 * tone that instrument's own marks carry on every drawing here. The one
 * nobody measures takes the tone the drawings give an unknown length.
 */
const TERMS = [
  { letter: 'z', says: 'The elevation of the sensor',    tone: 'unknown',   who: 'nobody measures' },
  { letter: 'h', says: 'The height of the water',        tone: 'satellite', who: 'the satellite reads' },
  { letter: 'd', says: 'The distance down to the water', tone: 'gauge',     who: 'the gauge reads' }
] as const

const term = (letter: string, tone: string): VNode =>
  h('i', { class: `tm-sum-term tm-sum-${tone}` }, letter)

const twoWays = (): VNode => h('div', { class: 'tm-opening tm-two-ways' }, [
  h('p', { class: 'tm-ask' }, 'Two ways to establish an elevation.'),
  h('div', { class: 'tm-ways' }, WAYS.map(way => h('div', { class: `tm-way tm-way-${way.side}` }, [
    h('span', { class: 'tm-way-when' }, way.when),
    h('span', { class: 'tm-way-title' }, way.title),
    h('p', {}, way.says)
  ])))
])

const identity = (): VNode => h('div', { class: 'tm-opening tm-identity' }, [
  h('p', { class: 'tm-sum', role: 'img', 'aria-label': 'z equals h plus d' }, [
    term('z', 'unknown'), h('span', { class: 'tm-sum-op' }, '='),
    term('h', 'satellite'), h('span', { class: 'tm-sum-op' }, '+'),
    term('d', 'gauge')
  ]),
  h('div', { class: 'tm-terms' }, TERMS.map(({ letter, says, tone, who }) => h('div', {}, [
    h('div', { class: `tm-terms-letter tm-sum-${tone}` }, letter),
    h('div', { class: 'tm-terms-says' }, says),
    h('div', { class: 'tm-terms-who' }, who)
  ]))),
  h('p', { class: 'tm-sum-said' }, [
    'Only one of the three has to be surveyed. A gauge reports ',
    term('d', 'gauge'),
    ' from the day it is installed and a satellite pass supplies ',
    term('h', 'satellite'),
    ', which leaves ',
    term('z', 'unknown'),
    ' as the one length this page is about.'
  ])
])

/**
 * A way into each page that takes one source in full, other than the page it is
 * drawn under, numbered as the drawing and the table number them, so a reader
 * who has met the figure already knows what each number stands for.
 */
const sources = (at?: string): VNode => h('div', { class: 'tm-sources' }, besides(at).map(source =>
  h('a', { class: 'tm-source', href: withBase(source.page) }, [
    h('span', { class: 'tm-source-number' }, String(numbered(source)).padStart(2, '0')),
    h('span', { class: 'tm-source-title' }, source.title),
    h('p', {}, source.says)
  ])))

const DRAWN: Record<Opening, (at?: string) => VNode> = {
  coast: () => h(CoastMap),
  graph: () => h(AnalysisGraph),
  identity,
  sources,
  'two-ways': twoWays
}

/**
 * The drawing a page opens or closes on.
 *
 * Args:
 *   named : What the page's frontmatter asks for, which is absent on most pages.
 *   at    : Which page it is being drawn under, which the rail of sources reads
 *     so it never leads back to the page a reader is already on.
 */
export const opening = (named: unknown, at?: string): VNode | null =>
  typeof named === 'string' && Object.hasOwn(DRAWN, named) ? DRAWN[named as Opening](at) : null
