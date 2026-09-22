import { type VNode, h } from 'vue'

import * as paint from '../../lib/shared/paint.ts'

/** What each mark on the strip stands for, since the drawing itself carries no words. */
export const READINGS: readonly {
  letter : string
  mark   : paint.Swatch
  name   : string
  says   : string
}[] = [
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
    letter : '',
    mark   : 'place',
    name   : 'What a pass leaves',
    says   : 'Every place the pass came over keeps the height it measured there, standing up from '
           + 'the datum at even intervals, with the gauge the last of them.'
  },
  {
    letter : '',
    mark   : 'pass',
    name   : 'The pass overhead',
    says   : 'Two swaths read the surface either side of the track, with a gap at nadir between '
           + 'them that an altimeter riding the track covers.'
  }
]

/** One entry of the key, which is the mark itself beside the words for what it records. */
const entry = (reading: (typeof READINGS)[number]): VNode => h('div', { class: 'tm-key' }, [
  h('i', { class: 'tm-key-mark', innerHTML: paint.key(reading.mark) }),
  h('p', { class: 'tm-key-head' }, [
    ...(reading.letter ? [h('em', { class: 'tm-key-letter' }, reading.letter)] : []),
    h('span', { class: 'tm-key-name' }, reading.name)
  ]),
  h('p', { class: 'tm-key-says' }, reading.says)
])

/**
 * The strip's key, which writes out what every mark on the drawing records. All
 * of them stand at once, since a reader meets the drawing and the words for it
 * together rather than reaching for one mark at a time.
 */
export const StripKey = (): VNode =>
  h('div', { class: 'tm-key-rack' }, READINGS.map(entry))
