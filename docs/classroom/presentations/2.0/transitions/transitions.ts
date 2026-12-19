/**
 * The twelve handoffs of the 2.0 talk in chapter order. The first frame of
 * each handoff starts its sound. The stage can also seek by the same clock
 * while the recording supplies the sound.
 */
import { take, type Reading } from '../../transition/take.ts'
import type { Moment, Take }  from '../../transition/transition.ts'
import { coins, page }        from './book.ts'
import { coast, trail }       from './coast.ts'
import { pier, planet }       from './pier.ts'
import { plucks }             from './plucks.ts'
import { rain, stream }       from './rain.ts'
import * as tide              from './tide.ts'

/**
 * All the movements run in milliseconds from the chapter boundary. Rewinding
 * across the last frame restores the veil the stage hid at the end.
 */
function gap(
  name     : string,
  duration : number,
  cue      : string,
  build    : (parts: Reading) => Moment
): Take {
  return take({
    cue,
    cueAt: 0,
    duration,
    name,
    build(parts) {
      const paint = build(parts)
      return (t, incoming, outgoing) => {
        parts.layer.style.display = ''
        paint(t * duration, incoming, outgoing)
      }
    }
  })
}

export const GAPS: Take[] = [
  gap('Each Gauge Plucked as It Leaves', 3000, 's12EachPlucks', plucks),
  gap('The Gauge Builds the Pier', 2400, 's23PierRises', pier),
  gap('Up Over the Pier, Out to the Earth', 3700, 's34UpAndOut', planet),
  gap('The Pass Rules the Page, Either Page', 2000, 'passRules', page),
  gap('Stonington Turns into the World', 2000, 'coinTurns', coins),
  gap('Following the Coast to Bar Harbor', 2200, 'coastFollow', trail),
  gap('The Record Rises and Falls as Rain', 1600, 's78Rain', rain),
  gap('The Anchors’ Passes Carry to the Seventeen', 2400, 's89Stream', stream),
  gap('The Bands Become the Staff and the Sea', 2400, 's910Rise', tide.staff),
  gap('The Sea Fills the Bar', 2400, 's1011SeaFills', tide.bar),
  gap('The Columns Stack into the Bar', 2200, 's1112BarStacks', tide.stack),
  gap('The Rail Bends into the Coast', 2400, 's1213RailTurns', coast)
]
