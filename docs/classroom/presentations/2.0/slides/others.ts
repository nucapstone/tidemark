/**
 * Slide 4, what others measured: a globe forming under SWOT's orbit, turning
 * in on each study's place in turn, with a ledger of the four studies beside
 * it. As each turn lands, the study's instrument lifts off the globe, arcs
 * over to its ledger entry, and sets down as the entry's own glyph, where the
 * entry opens on its figure and the plot of what the study found. The last
 * turn lands on Maine, where SWOT crosses over a new gauge.
 */
import type { Scene, Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { buildCouriers, buildLedger, flyCouriers, openLedger } from './ledger.ts'
import { aimFocus, buildOrb, placeMarks, pose, sizeOrb } from './orb.ts'
import { put } from './motion.ts'
import { flyOrbit } from './orbit.ts'
import { MOMENTS, REST, TAKE, TALK, type Moment } from './studies.ts'
import { EASE, clock, steps } from './timeline.ts'

/**
 * The take's seconds that `TALK.pace` places: each beat's opening, the end of
 * the voice, and the end of the rest after it.
 */
const marks = [...TAKE.starts, TAKE.total - REST, TAKE.total]

/**
 * The stretch from each of those marks to the next as a move between the talk's
 * seconds at both.
 */
const moves = marks
  .slice(1)
  .map((to, index) => [marks[index]!, to - marks[index]!, TALK.pace[index + 1]!, EASE.line] as const)

const spoken = clock(TAKE)

/**
 * The second of the recorded talk the scene draws, counted from the end of the
 * change into the slide. It is undefined where the scene's clock is not the
 * take's second, and at the end of a beat before the last, where a stepped
 * reader sees the beat whole.
 */
function talked(s: Scene): number | undefined {
  const at = s.seconds()
  const end = TAKE.starts[s.beat + 1]
  if (Math.abs(at - spoken(s)) >= 1e-3 || (end !== undefined && at > end - 1e-3)) return undefined
  return steps(at, 0, moves)
}

/**
 * Slide 4 in its five beats: the globe forming under SWOT's orbit, then each
 * study's place in turn.
 */
export const OTHERS: Slide = {
  beats: ['The orbit', 'Bass Strait', 'The East Coast', 'The Atlantic', 'Maine'],
  cls: 'tk-others',
  name: 'What others measured',

  draw(sc) {
    heading(sc, 'RELATED WORK', 'What others measured')
    const lapses = new Map<Moment, number>()
    const lapse = (key: Moment): number => lapses.get(key) ?? -1
    const orb = buildOrb(sc)
    const { entries, ledger } = buildLedger(sc, lapse)
    const couriers = buildCouriers(sc)

    let carried = false
    sc.tick(s => {
      const reached = talked(s)
      // Until the talk passes `held`, the globe keeps the look the change into the slide carries it with.
      const carries = reached !== undefined && reached < TALK.held - 1e-3
      // Every second before `held` draws the same frame, so it is written once.
      if (carries && carried) return
      carried = carries
      orb.stage.classList.toggle('tk-carried', carried)
      const talk = reached === undefined ? undefined : Math.max(TALK.held, reached)
      const since = TAKE.starts.map((_, beat) => {
        if (talk !== undefined) return talk - TALK.beats[beat]!
        return s.beat < beat ? -1e3 : s.p(beat, 1e4, 0, v => v) * 1e4
      })
      for (const [moment, [beat, delay]] of Object.entries(MOMENTS) as [Moment, readonly [number, number]][]) {
        const said = TALK.said[moment]
        lapses.set(moment, talk !== undefined && said !== undefined ? talk - said : since[beat]! - delay)
      }
      const frame = pose(lapse, talk ?? s.seconds(), since, talk !== undefined)
      sizeOrb(orb, frame)
      flyOrbit(orb, frame)
      placeMarks(orb, frame)
      const { act, heights, tops } = openLedger(ledger, entries, lapse)
      // WebKit draws a clip under a clear group, so a shut entry's open face is undisplayed.
      for (const { open } of entries) put(open, 'display', open.getAttribute('opacity') === '0.0' ? 'none' : 'inline')
      aimFocus(orb, frame, act)
      flyCouriers(couriers, entries, frame, tops, heights)
    })
  }
}
