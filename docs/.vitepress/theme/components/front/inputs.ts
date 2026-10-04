import { type VNode, h } from 'vue'

import { GLOSSARY }     from '../../../lib/glossary/entries.ts'
import * as coast      from '../../../lib/shared/gauges/coast.ts'
import * as marks      from '../../../lib/shared/drawing/marks.ts'
import type { Length } from '../../../lib/shared/drawing/paint.ts'

/**
 * One input the comparison reads, as the marks it wears, what it provides, and
 * how the project reaches it. An input that supplies one of the two readings
 * the sum adds names that reading as `adds`, and `links` maps a name in its
 * title to the glossary entry whose source that name links to.
 */
interface Input {
  says   : string
  shows  : readonly string[]
  stamps : readonly string[]
  title  : string
  adds?  : Length
  links? : Readonly<Record<string, string>>
}

export const INPUTS: readonly Input[] = [
  {
    adds   : 'h',
    links  : { 'NASA Earthdata': 'Earthdata' },
    says   : 'Water surface heights along each pass over the Gulf of Maine.',
    shows  : [marks.key('pass')],
    stamps : ['Free account'],
    title  : 'SWOT, through NASA Earthdata'
  },
  {
    adds   : 'd',
    links  : { GMRI: 'GMRI', NERACOOS: 'NERACOOS' },
    says   : 'Water level series from Maine’s low-cost tide gauges.',
    shows  : [marks.key('d')],
    stamps : ['Public ERDDAP'],
    title  : 'The GMRI and NERACOOS gauges'
  },
  {
    says   : 'Where each gauge sits, which kind of sensor measures the water there, and which of them '
           + 'have a surveyed elevation.',
    shows  : [coast.keyMark('anchor'), coast.keyMark('target')],
    stamps : ['Shipped'],
    title  : 'The station catalog'
  },
  {
    links  : { NOAA: 'CO-OPS' },
    says   : 'Water levels with established datums at every Maine station NOAA still operates, and at '
           + 'Wells, which it removed in 2022, and from the gauges the USGS runs on the Kennebec and '
           + 'the Saco.',
    shows  : [coast.keyMark('anchor')],
    stamps : ['NOAA · Public API', 'USGS · Public ERDDAP'],
    title  : 'NOAA and USGS anchor gauges'
  },
  {
    says   : 'The surveyed elevation of each sensor that has one, and any series from before a gauge '
           + 'joined the ERDDAP.',
    shows  : [marks.key('bench')],
    stamps : ['By hand'],
    title  : 'The stakeholder'
  }
]

const card = (input: Input): VNode => h('li', {
  class: ['tm-bubble', 'tm-input', { 'tm-input-adds': input.adds }]
}, [
  h('p', { class: 'tm-input-head' }, [
    h('span', { class: 'tm-input-marks', innerHTML: input.shows.join('') }),
    h('span', { class: 'tm-input-title' }, linked(input.title, input.links))
  ]),
  h('p', { class: 'tm-input-says' }, input.says),
  h('p', { class: 'tm-input-stamps' }, input.stamps.map(stamp => h('span', { class: 'tm-stamp' }, stamp)))
])

/**
 * The inputs the comparison reads, one card each with the marks the drawings
 * give it and a stamp for how the project reaches it, set ahead of the
 * section's own words. The two readings the sum adds are set wider.
 *
 * Args:
 *   words: The section's own words, which follow the cards.
 */
export const inputs = (words?: () => VNode[]): VNode => h('div', { class: 'tr tm-inputs' }, [
  h('ul', { class: 'tm-inputs-cards' }, INPUTS.map(card)),
  ...words?.() ?? []
])

/**
 * Splits `text` around each name `links` carries, setting every one as a link
 * to the source its glossary entry cites.
 */
const linked = (text: string, links: Input['links'] = {}): (string | VNode)[] =>
  Object.entries(links).reduce<(string | VNode)[]>((parts, [name, term]) => parts.flatMap(part =>
    typeof part === 'string'
      ? part.split(name).flatMap((piece, index) => index ? [sourced(name, term), piece] : [piece])
      : [part]), [text]).filter(part => part !== '')

const sourced = (name: string, term: string): VNode =>
  h('a', { href: GLOSSARY[term]!.source!.url, rel: 'noreferrer', target: '_blank' }, name)
