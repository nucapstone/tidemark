import { type VNode, type VNodeArrayChildren, h } from 'vue'

import { LETTER_TAG, lettered } from '../../lib/shared/letters.ts'
import * as marks               from '../../lib/shared/marks.ts'
import { type Length }          from '../../lib/shared/paint.ts'

interface Reading {
  mark    : marks.Swatch
  name    : string
  says    : string
  letter? : Length
}

/**
 * One row of a key as a page sets it, its swatch drawn beside the name it goes
 * by and the sentence saying what it records.
 */
export interface Row {
  drawn   : string
  name    : string
  says    : string | VNodeArrayChildren
  letter? : Length
}

export const READINGS: readonly Reading[] = [
  {
    letter : 'h',
    mark   : 'above',
    name   : 'Above the datum',
    says   : 'The water’s height above the datum, which the pass reads in the instant its track '
           + 'comes over the dock and never between one crossing and the next.'
  },
  {
    letter : 'd',
    mark   : 'below',
    name   : 'Down to the water',
    says   : 'The distance from the sensor down to the water, which is the whole of what the gauge '
           + 'itself reports and the reason its record cannot be read as a height.'
  },
  {
    letter : 'z',
    mark   : 'solve',
    name   : 'The sum nobody has',
    says   : 'The sensor’s own height above the datum, which is the two lengths above added '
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

const entry = (reading: Reading): VNode => keyRow({ ...reading, drawn: marks.key(reading.mark) })

export const keyRow = ({ drawn, letter, name, says }: Row): VNode => h('div', { class: 'tm-key' }, [
  h('i', { class: 'tm-key-mark', innerHTML: drawn }),
  h('p', { class: 'tm-key-head' }, [
    letter ? spelled(letter, 'tm-key-letter') : null,
    h('span', { class: 'tm-caps tm-key-name' }, name)
  ]),
  h('p', { class: 'tm-key-says' }, says)
])

/**
 * A length's letter where words set it rather than a drawing, which a key's
 * row, the identity's terms, and the sentence beneath them all write.
 */
export const spelled = (letter: Length, ...classes: string[]): VNode =>
  h(LETTER_TAG, { class: [...classes, lettered(letter)] }, letter)

/**
 * The strip's key, which writes out what every mark on the drawing records. All
 * of them stand at once, since a reader meets the drawing and the words for it
 * together rather than reaching for one mark at a time. Each letter takes the
 * face and the color a page gives the length it names.
 */
export const StripKey = (): VNode =>
  h('div', { class: 'tm-key-rack' }, READINGS.map(entry))
