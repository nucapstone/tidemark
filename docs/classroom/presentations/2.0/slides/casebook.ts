/**
 * Slide 10, the big misses are the gauges: a tide staff stands in the sea, and
 * each case reads on it as SWOT's water line against the level the gauge
 * published, the mark moving from Stonington to Jordan's Pier, dropping at
 * Jonesport, left standing in a culvert at Lindsey Brook, and set beside the
 * hairline SWOT's processing moved a gauge by. The left column tells each
 * case, the locator rings its gauge, and a card keeps each figure.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { cards } from './casebook-cards.ts'
import { jonesport, lindsey, processing } from './casebook-cases.ts'
import { OPEN } from './casebook-data.ts'
import { locator } from './casebook-locator.ts'
import { RECORDING } from './casebook-said.ts'
import { column } from './casebook-sheets.ts'
import { staffAndSea } from './casebook-staff.ts'
import { clock } from './timeline.ts'

/**
 * Writes each part's `opacity` attribute into its own style as well, since any
 * rule of a page's sheets outranks the attribute and could show a part the
 * slide holds hidden.
 */
function hold(parts: NodeListOf<SVGElement>): void {
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!
    const value = part.getAttribute('opacity')
    if (value !== null) part.style.opacity = value
  }
}

/**
 * The second the slide draws for `now` in `beat`. The next sheet can turn just
 * before a beat ends, so a beat held at its end stops where that turn starts.
 */
function settled(beat: number, now: number): number {
  const end = RECORDING.starts[beat + 1] ?? RECORDING.total
  const turn = OPEN.find(at => at < end && end - at < 0.2)
  return turn !== undefined && now >= end ? turn : now
}

/**
 * Slide 10 in its six beats: the cover, Stonington and Jordan's Pier,
 * Jonesport, Lindsey Brook, SWOT's processing, and Stonington again.
 */
export const CASEBOOK: Slide = {
  beats: [
    'The casebook',
    'Stonington and Jordan’s Pier',
    'Jonesport',
    'Lindsey Brook',
    'SWOT’s processing',
    'Stonington again'
  ],
  cls: 'tk-casebook',
  name: 'The big misses are the gauges',

  draw(sc) {
    const read = clock(RECORDING)
    heading(sc, 'INTERPRETATION', 'The big misses are the gauges')
    // The transition from slide 9 brings this in after the rest of the slide.
    const scene = sc.g({ 'data-tide': '' })
    const stage = staffAndSea(sc, scene)
    const step = jonesport(sc, scene)
    const brook = lindsey(sc, scene)
    const hair = processing(sc, scene)
    const map = locator(sc)
    const left = column(sc)
    const row = cards(sc)
    const parts = sc.svg.querySelectorAll<SVGElement>('*')
    sc.tick(s => {
      const now = settled(s.beat, read(s))
      stage.paint(now, s.seconds())
      step.paint(now)
      brook.paint(now)
      hair.paint(now)
      map.paint(now)
      left.paint(now)
      row.paint(now)
      hold(parts)
    })
  }
}
