import { type VNode, h } from 'vue'

import { lettered } from '../../lib/shared/letters.ts'
import * as marks   from '../../lib/shared/marks.ts'
import { CADENCE }  from '../../lib/shared/network-schemas.ts'
import { tone }     from '../../lib/shared/paint.ts'

type Letter = (typeof TERMS)[number]['letter']

/**
 * How often the satellite comes back over the same stretch of coast, which the
 * two ways and the cadence under the survey both name.
 */
const REPEAT = '21 days'
/**
 * The three lengths the comparison rests on, and which instrument supplies each
 * one.
 */
const TERMS = [
  { letter: 'z', says: 'The elevation of the sensor',    who: 'a survey fixes' },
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
    title : `A satellite, every ${REPEAT}`,
    when  : 'This project asks'
  }
] as const

const gap = (late: boolean, measured: boolean): VNode =>
  h('span', { class: ['tm-cadence-gap', { 'tm-cadence-late': late }] }, measured
    ? [h('span', { class: 'tm-cadence-dim' }), h('span', { class: 'tm-cadence-said' }, REPEAT)]
    : [])

const lane = (kind: string, name: string, says: string, laid: VNode[]): VNode[] => [
  h('p', { class: 'tm-cadence-label' }, [h('span', { class: 'tm-caps' }, name), h('span', {}, says)]),
  h('div', { class: ['tm-cadence-lane', `tm-cadence-${kind}`] }, laid)
]

const pass = (late: boolean): VNode =>
  h('span', { class: ['tm-cadence-pass', { 'tm-cadence-late': late }], innerHTML: marks.key('pass') })

/**
 * A length's letter where words set it rather than the sum.
 */
const spelled = (letter: Letter, ...classes: string[]): VNode =>
  h('var', { class: [...classes, lettered(letter)] }, letter)

/**
 * The sum in the display face, each letter in the hue its length is drawn in.
 */
export const sum = (): VNode => h('p', { 'aria-label': 'z equals h plus d', class: 'tm-sum', role: 'img' }, [
  term('z'), h('span', { class: 'tm-sum-op' }, '='),
  term('h'), h('span', { class: 'tm-sum-op' }, '+'),
  term('d')
])

const term = (letter: Letter): VNode => h('i', { class: ['tm-sum-term', tone(letter)] }, letter)

/**
 * The survey's wait beside the satellite's repeat, from the day a gauge is
 * installed. The survey's lane runs on with no end drawn, since nobody can say
 * when a crew comes, and the satellite's lane carries a pass at every repeat,
 * with the length of one repeat measured between the first two. The words are
 * the page's own text, so they reflow at any width, and a phone keeps the
 * first few passes.
 */
export function cadence(): VNode {
  const along = Array.from({ length: CADENCE.passes }, (_, index) => {
    const late = index >= CADENCE.kept
    return index === 0 ? [pass(late)] : [gap(late, index === 1), pass(late)]
  })

  return h('div', {
    'aria-label' : 'Two tracks from the day a gauge is installed. The survey track runs open ended until a '
                 + `crew can come. The satellite track carries a pass every ${REPEAT}.`,
    class        : 'tr tm-opening tm-cadence',
    role         : 'img'
  }, [
    h('p', { class: 'tm-caps tm-cadence-installed' }, [
      h('span', { class: 'tm-cadence-gauge', innerHTML: marks.key('gauge') }),
      'Gauge installed'
    ]),
    ...lane('survey', 'A survey', 'until a crew can come', [h('span', { class: 'tm-cadence-wait' })]),
    ...lane('passes', 'The satellite', 'on a fixed repeat', along.flat())
  ])
}

export function identity(): VNode {
  return h('div', { class: 'tr tm-opening tm-identity' }, [
    sum(),
    h('div', { class: 'tm-terms' }, TERMS.map(({ letter, says, who }) => h('div', {}, [
      spelled(letter, 'tm-terms-letter'),
      h('div', { class: 'tm-terms-says' }, says),
      h('div', { class: 'tm-caps tm-terms-who' }, who)
    ]))),
    h('p', { class: 'tm-sum-said' }, [
      'Only one of the three has to be surveyed. A gauge reports ',
      spelled('d'),
      ' from the day it is installed and a satellite pass supplies ',
      spelled('h'),
      ', which leaves ',
      spelled('z'),
      ' as the one length this page is about.'
    ])
  ])
}

export function twoWays(): VNode {
  return h('div', { class: 'tm-opening tm-two-ways' }, [
    h('p', { class: 'tm-ask' }, 'Two ways to establish an elevation.'),
    h('div', { class: 'tm-ways' }, WAYS.map(way => h('div', { class: `tm-way tm-way-${way.side}` }, [
      h('span', { class: 'tm-caps tm-way-when' }, way.when),
      h('span', { class: 'tm-way-title' }, way.title),
      h('p', {}, way.says)
    ])))
  ])
}
