import { keyTiles }   from '@tidemark/kit/chrome'
import { tv }         from 'tailwind-variants/lite'
import { type VNode } from 'vue'

import { LETTER_TAG, isLength, lettered } from '../../lib/shared/drawing/letters.ts'
import * as marks                         from '../../lib/shared/drawing/marks.ts'
import * as paint                         from '../../lib/shared/drawing/paint.ts'
import { type KeyEntry, paintOf }         from '../../lib/shared/front/strip/strip.ts'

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
 * The parts of the strip's key, whose length's letter stands beside its
 * swatch, as the drawing sets it beside the length itself, and whose name
 * wraps on a phone, where its tile stands as wide as the column.
 */
const PARTS = tv({
  slots: {
    said : 'tm-caps whitespace-nowrap max-48:whitespace-normal',

    letter: [
      'absolute top-1/2 left-letter -translate-y-14/25 text-26/1',
      'max-48:left-letter-near max-48:text-21'
    ]
  }
})()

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

/**
 * A length's letter where words set it rather than a drawing, beside any class
 * a component sizes it by.
 */
export const spelled = (letter: paint.Length, ...classes: string[]): VNode =>
  <LETTER_TAG class={[...classes, lettered(letter)]}>{letter}</LETTER_TAG>

/**
 * The strip's key, which writes out what every mark on the drawing records. All
 * of them stand at once, since a reader meets the drawing and the words for it
 * together rather than reaching for one mark at a time, and the one a reader
 * points at lights while the rest of the key dims.
 *
 * Args:
 *   lit: The entry a reader points at on the key.
 */
export const StripKey = (lit?: KeyEntry): VNode => keyTiles(READINGS.map(({ mark, name, says }) => ({
  beside : isLength(mark) ? spelled(mark, PARTS.letter()) : undefined,
  class  : isLength(mark) ? '48:max-80:col-span-2' : '48:max-80:col-span-3',
  drawn  : marks.key(mark),
  entry  : mark,
  hue    : paint.token(paintOf(mark)),
  name   : <span class={PARTS.said()}>{name}</span>,
  told   : says
})), lit)
