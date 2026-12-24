/**
 * The twelve handoffs of the 2.0 talk in chapter order. The first frame of
 * each handoff starts its sound. The stage can also seek by the same clock
 * while the recording supplies the sound.
 */
import { coins, page } from './book.ts'
import { coast } from './coast.ts'
import { turn } from './frame.ts'
import { pier } from './pier.ts'
import { planet } from './planet.ts'
import { plucks } from './plucks.ts'
import { rain, stream } from './rain.ts'
import { stack } from './stack.ts'
import * as tide from './tide.ts'
import { trail } from './trail.ts'

/** What draws each change, in the order of `TURNS`. */
const BUILDS = [plucks, pier, planet, page, coins, trail, rain, stream, tide.staff, tide.bar, stack, coast]

export const GAPS = BUILDS.map((build, index) => turn(index, build))
