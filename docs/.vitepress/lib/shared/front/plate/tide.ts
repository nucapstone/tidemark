import { of }       from '../../drawing/paint.ts'
import { rungs }    from '../../drawing/recorder.ts'
import * as schemas from './schemas.ts'
import * as svg     from '../../drawing/svg.ts'

/**
 * Where First Soundings' staff stands once the page has laid it out, as
 * the top edge of each section's row, where its graduation runs and the water
 * rests, how tall a line of a section's question stands, how far across the
 * graduations run to clear the numbers, where the datum stands, and how wide
 * the staff runs.
 */
export interface Laid {
  floor : number
  line  : number
  reach : number
  tops  : readonly number[]
  width : number
}

/**
 * Where the water behind First Soundings stands, how fast it moves, and how
 * fast that motion is changing, each in the units of the page it is drawn on.
 */
export interface Level {
  a : number
  v : number
  y : number
}

/**
 * How First Soundings' surface stands at one moment, as how many seconds the
 * swells have drifted, how tall they stand, how far along their cycle a line
 * runs, how far the surface tilts, and how wide it runs.
 */
interface Swelling {
  clock : number
  rough : number
  shift : number
  tilt  : number
  width : number
}

/**
 * The water drawn at one moment, as its surface, the fainter line under it,
 * and the body beneath, on a layer standing `top` down the staff and `depth`
 * deep.
 */
export interface Waterline {
  body  : string
  depth : number
  line  : string
  top   : number
  under : string
}

/**
 * The surface of First Soundings' water at a place, as the sum of its
 * swells drifting with the clock, tilted across the width it runs.
 */
function swelled(x: number, at: Swelling, rise: schemas.Rise): number {
  const { clock, rough, shift, tilt, width } = at
  const swells = rise.swells.reduce((sum, one) =>
    sum + rough * one.share * Math.sin(svg.TAU * (x / one.length - one.speed * clock) + one.phase + shift), 0)
  return swells + tilt * (x / width - 0.5)
}

/**
 * Each section's graduation, run from the staff's rail along the section's top
 * edge until it clears the section's number.
 */
export const graduations = ({ reach, tops }: Laid, { x }: schemas.Rungs = schemas.RUNGS): string[] =>
  tops.map(top => svg.level(top, x, reach))

/**
 * Carries the water `seconds` on toward the rung standing at `to`, on the
 * damped spring. The pull and the damping set the acceleration, which moves the
 * speed before the speed moves the water, so a step as long as a frame stays
 * steady.
 */
export function risen(
  was                : Level,
  to                 : number,
  seconds            : number,
  { damping, hertz } : schemas.Rise = schemas.RISE
): Level {
  const omega = svg.TAU * hertz
  const a     = -omega * omega * (was.y - to) - 2 * damping * omega * was.v
  const v     = was.v + a * seconds
  return { a, v, y: was.y + v * seconds }
}

/**
 * First Soundings' staff as the page has laid it out, meaning its rail, a
 * graduation every step of a line of a section's question from the datum up to
 * the last section's top edge, less the one each section's own graduation
 * stands on, and the datum across the whole width. Every section spans whole
 * lines, so every step up from the datum lands on the same pitch.
 */
export function ruling(
  { floor, line, tops, width } : Laid,
  { ladder, x }                : schemas.Rungs = schemas.RUNGS
): string {
  const pitch    = line / ladder.at(-1)!.every
  const steps    = (y: number): number => Math.round((floor - y) / pitch)
  const sections = new Set(tops.map(steps))
  const between  = svg.range(1, steps(tops.at(-1)!), 1).filter(step => !sections.has(step))
  return [
    svg.el('path', { class: of('rail'), d: svg.plumb(x, tops.at(-1)!, floor) }),
    ...rungs(between, ladder, (step, picked) =>
      svg.ticks(picked.map(taken => floor - taken * pitch), x, step.reach, false)),
    svg.el('path', { class: of('datum'), d: svg.level(floor, 0, width) })
  ].join('')
}

/**
 * Raises the shortest of the staff's rows to one height, in whole lines, until
 * the rows together run at least `least` lines, so the rungs over the raised
 * rows stand evenly apart, and leaves every row as it is where they already run
 * that far.
 */
export function spread(lines: readonly number[], least: number): number[] {
  const raised = (even: number): number[] => lines.map(one => Math.max(one, even))
  const total  = (even: number): number => raised(even).reduce((sum, one) => sum + one, 0)
  return raised(svg.range(0, least, 1).find(even => total(even) >= least) ?? least)
}

/**
 * First Soundings' water at one moment. The swells stand taller the faster
 * the water moves and the surface tilts with its acceleration, so the water is
 * choppy while it rises and calms as it settles, and the body fills down to
 * the datum at `floor`.
 *
 * Args:
 *   level : Where the water stands and how it moves.
 *   clock : How many seconds the swells have drifted.
 *   width : How wide the water runs.
 *   floor : Where the datum stands on the staff.
 *   rise  : How the water moves.
 */
export function waterline(
  level : Level,
  clock : number,
  width : number,
  floor : number,
  rise  : schemas.Rise = schemas.RISE
): Waterline {
  const { head, rough, step, tilt, under } = rise
  const moving: Swelling = {
    clock : clock,
    rough : rough.base + Math.min(rough.most, Math.abs(level.v) * rough.gain),
    shift : 0,
    tilt  : svg.clamp(level.a * tilt.gain, -tilt.most, tilt.most),
    width : width
  }
  const beneath = {
    ...moving,
    rough : moving.rough * under.share,
    shift : under.phase,
    tilt  : moving.tilt * under.share
  }
  const surface = svg.sampled(0, width, step, x => head + swelled(x, moving, rise))
  const depth   = Math.max(0, floor - level.y + head)

  return {
    body  : svg.polygon([...surface, [width, depth], [0, depth]]),
    depth : depth,
    line  : svg.trail(surface),
    top   : level.y - head,
    under : svg.trail(svg.sampled(0, width, step, x => head + under.drop + swelled(x, beneath, rise)))
  }
}
