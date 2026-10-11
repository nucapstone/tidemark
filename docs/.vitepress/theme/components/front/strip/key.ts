import { type VNode, type VNodeArrayChildren, h } from 'vue'

import { isLength, LETTER_TAG, lettered } from '../../../../lib/shared/drawing/letters.ts'
import * as marks                         from '../../../../lib/shared/drawing/marks.ts'
import * as paint                         from '../../../../lib/shared/drawing/paint.ts'
import { type KeyEntry, paintOf }         from '../../../../lib/shared/front/strip/strip.ts'

/**
 * One entry of the strip's key, as the swatch it draws, where a length's
 * swatch also sets that length's letter beside it.
 */
interface Reading {
  mark : KeyEntry
  name : string
  says : string
}

/**
 * One row of a key as a page sets it, its swatch drawn beside the name it goes
 * by and the sentence saying what it records.
 */
export interface Row {
  drawn : string
  name  : string
  says  : string | VNodeArrayChildren
}

export const READINGS: readonly Reading[] = [
  {
    mark : 'h',
    name : 'Above the datum',
    says : 'The water’s height above the datum, which the pass reads in the instant its track '
         + 'comes over the dock and never between one crossing and the next.'
  },
  {
    mark : 'd',
    name : 'Down to the water',
    says : 'The distance from the sensor down to the water, which is the whole of what the gauge '
         + 'itself reports and the reason its series cannot be read as a height.'
  },
  {
    mark : 'z',
    name : 'The sum nobody has',
    says : 'The sensor’s own height above the datum, which is the two lengths above added '
         + 'together and the figure a survey crew would otherwise have to come out and supply.'
  },
  {
    mark : 'place',
    name : 'What a pass leaves',
    says : 'Every place the pass came over keeps the height it measured there, standing up from '
         + 'the datum at even intervals, with the gauge the last of them.'
  },
  {
    mark : 'pass',
    name : 'The pass overhead',
    says : 'Two swaths read the surface either side of the track, and an altimeter pointed '
         + 'straight down the track measures the gap at nadir between them.'
  }
]

export const keyRow = ({ drawn, name, says }: Row): VNode => h('div', { class: 'tm-key' }, [
  h('i', { class: 'tm-key-mark', innerHTML: drawn }),
  h('p', { class: 'tm-key-head' }, [h('span', { class: 'tm-caps tm-key-name' }, name)]),
  h('p', { class: 'tm-key-says' }, says)
])

/**
 * A length's letter where words set it rather than a drawing, beside any class
 * a component sizes it by.
 */
export const spelled = (letter: paint.Length, ...classes: string[]): VNode =>
  h(LETTER_TAG, { class: [...classes, lettered(letter)] }, letter)

/**
 * One entry as a tile of the key, its swatch drawn large in a well beside the
 * letter a length goes by, above its name and what it records, which the
 * keyboard's focus stops at in turn. A tile's ring and wash take the paint its
 * marks are drawn in, the water's for the pass's two.
 */
const tile = ({ mark, name, says }: Reading, lit?: KeyEntry): VNode => h('li', {
  'class'      : ['tm-bubble', 'tm-key-tile', { 'tm-key-lit': mark === lit }],
  'data-entry' : mark,
  'style'      : { '--tm-key-hue': paint.token(paintOf(mark)) },
  'tabindex'   : 0
}, [
  h('div', { class: 'tm-card-well tm-key-well' }, [
    h('span', { class: 'tm-key-drawn', innerHTML: marks.key(mark) }),
    isLength(mark) ? spelled(mark, 'tm-key-letter') : null
  ]),
  h('div', { class: 'tm-key-words' }, [
    h('p', { class: 'tm-key-head' }, [h('span', { class: 'tm-caps tm-key-name' }, name)]),
    h('p', { class: 'tm-key-told' }, says)
  ])
])

/**
 * The strip's key, which writes out what every mark on the drawing records. All
 * of them stand at once, since a reader meets the drawing and the words for it
 * together rather than reaching for one mark at a time, and the one a reader
 * points at lights while the rest of the key dims.
 *
 * Args:
 *   lit: The entry a reader points at on the key.
 */
export const StripKey = (lit?: KeyEntry): VNode =>
  h('ul', { class: ['tr', 'tm-key-tiles', { 'tm-key-lighting': lit }] }, READINGS.map(one => tile(one, lit)))
