/**
 * The twelve handoffs of the 2.0 talk in chapter order. The first frame of
 * each handoff starts its sound. The stage can also seek by the same clock
 * while the recording supplies the sound.
 */
import { coins, page } from './book.ts'
import { coast } from './coast.ts'
import { gap } from './frame.ts'
import { pier } from './pier.ts'
import { planet } from './planet.ts'
import { plucks } from './plucks.ts'
import { rain, stream } from './rain.ts'
import { stack } from './stack.ts'
import * as tide from './tide.ts'
import { trail } from './trail.ts'

export const GAPS = [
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
  gap('The Columns Stack into the Bar', 2200, 's1112BarStacks', stack),
  gap('The Rail Bends into the Coast', 2400, 's1213RailTurns', coast)
]
