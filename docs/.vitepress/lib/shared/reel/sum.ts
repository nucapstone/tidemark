import * as svg from '@tidemark/kit/drawing'

import { measurementChain }          from '../drawing/drawings.ts'
import { LENGTH_ORDER }              from '../drawing/letters.ts'
import * as paint                    from '../drawing/paint.ts'
import * as network                  from '../network/schemas.ts'
import { HIGH, LOW }                 from '../network/water.ts'
import { Framing, type Take, turns } from './frames.ts'

/**
 * How the tide runs under the switch's SWOT pass in a reel: one tide every
 * `period` seconds, from the water's highest stand down to its lowest and
 * back, while the swell runs `swells` of its lengths toward the gauge. The sum
 * is set `size` times the size a drawing sets a length's letter, its middle
 * `at` in the drawing's own units, over the deck at the drawing's right.
 */
interface Tide {
  at     : svg.Point
  period : number
  size   : number
  swells : number
}

/**
 * How the measurement chain fills the reel.
 */
const FRAMING           = new Framing(network.ORBITED.width, network.ORBITED.height)
export const TIDE: Tide = { at: [330, 18], period: 6, size: 0.7, swells: 3 }

/**
 * The sum `h + d = z`, each letter in its own length's tone and each sign in
 * the drawings' ink, set in the face a formula's letters take.
 */
function sum({ at: [x, y], size }: Tide = TIDE): string {
  const [h, d, z] = LENGTH_ORDER
  const parts     = [h, '+', d, '=', z].map((part, index) => {
    const sign   = part === '+' || part === '='
    const letter = svg.words(part, {
      class : sign ? 'tm-reel-sign' : paint.of('serif'),
      x     : (index - 2) * 22,
      y     : 0
    })
    return sign ? letter : svg.el('g', { class: paint.tone(part as paint.Length) }, [letter])
  })
  return svg.el('g', { transform: `translate(${svg.xy([x, y])}) scale(${size})` }, parts)
}

/**
 * The switch's SWOT pass through one tide, the satellite reading `h` and the
 * gauge reading `d` as the water rises and falls between them, while `z`, the
 * sum the two add up to, stands still.
 */
export const TIDE_SUM: Take = {
  said   : 'A satellite and a gauge reading one water surface through a tide, the height h and the distance '
         + 'd trading length while the sensor’s elevation z they add up to stays put',
  frames : delay => {
    const { period, swells } = TIDE
    return turns(period, delay).map(turn => {
      const water = svg.lerp(HIGH, LOW, (1 - Math.cos(svg.TAU * turn)) / 2)
      const swell = { ...network.ORBITED.swell, lag: -svg.TAU * swells * turn }
      const chain = measurementChain({ ...network.ORBITED, swell, water })
      return FRAMING.grounded(TIDE_SUM.said, [FRAMING.scaled([...chain.marks, sum()])])
    })
  }
}
