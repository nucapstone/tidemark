/**
 * The shot over slide 3's pier swings overhead and pulls out to the globe with
 * Portland under the pier.
 */
import { type Live, assign, clamp, cubicOut, lerp, node, sineInOut } from '@tidemark/kit/drawing'
import { bisectLeft, cumsum } from 'd3-array'

import { H, W } from '../../stage/schemas.ts'
import { opacityOf } from '../../stage/svg.ts'
import type { Boxed } from '../../transition/geometry.ts'
import { afterwards, away, type Reading, unclipCorner } from '../../transition/take.ts'
import { fx } from '../slides/motion.ts'
import { openedGlobe, portland } from './earth.ts'
import * as frame from './frame.ts'

type Box = Pick<Boxed, 'h' | 'w' | 'x' | 'y'>

/**
 * The pier's width seen from overhead, from one edge of its deck to the other.
 */
const DEPTH = 84
/**
 * The milliseconds at which the pull back's sound enters and lands, and the
 * swing's enters and lands, each on its note in `s34UpAndOut`.
 */
const FIFTH = 36
const HIGH_A = 1758
const MALLET_A = 3126
const MALLET_E = 990
/**
 * The scale the pier is seen at from overhead, the Earth whole being one.
 */
const NEAR = 48
/**
 * A millisecond at which the pier rests seen from overhead, ahead of the
 * pull back that shows the Earth.
 */
const RESTING = (MALLET_E + HIGH_A) / 2
/**
 * The height at which the pier stands, seen from overhead.
 */
const middle = H / 2
/**
 * The steps a flight's speed is summed over.
 */
const STEPS = 1000
/**
 * The width of a pile's top and of the sensor, seen from overhead.
 */
const TOP = 22

/**
 * The share of its way a motion has come at each millisecond, its speed over
 * its run following `speed`, so that it starts at `start` and has come the
 * share `at` of the way at `land`.
 */
function flight(at: number, land: number, start: number, speed: (share: number) => number): (ms: number) => number {
  const way = [0, ...cumsum(Array.from({ length: STEPS }, (_, k) => speed((k + 0.5) / STEPS)))]
  const whole = way[STEPS]!
  const k = bisectLeft(way, at * whole) - 1
  const reached = (k + (at * whole - way[k]!) / (way[k + 1]! - way[k]!)) / STEPS
  const run = (land - start) / reached
  return ms => {
    const step = clamp((ms - start) / run) * STEPS
    const from = Math.min(Math.floor(step), STEPS - 1)
    return lerp(way[from]!, way[from + 1]!, step - from) / whole
  }
}

/**
 * Draws the pier's parts on slide 3 as rects in `plan`, each with the box it
 * holds from the side and the one it holds seen from overhead.
 */
function overhead(from: SVGSVGElement, outgoing: HTMLElement, plan: SVGGElement) {
  const part = (selector: string): Element => from.querySelector(selector)!
  const [deck, ...piles] = [...from.querySelectorAll('rect.tk-wood')].map(wood => frame.bounds(wood, outgoing))
  const sensor = part('rect.tk-gauge')
  const sea = getComputedStyle(part('.tk-water'))
  const ink = getComputedStyle(part('text.tk-label')).fill
  const timber = getComputedStyle(part('rect.tk-wood')).fill
  const reshaped = (attributes: Live, start: Box, stop: Box, round: readonly [number, number] = [0, 0]) => ({
    mark: node('rect', attributes, plan),
    round,
    start,
    stop
  })
  const water = reshaped(
    { fill: sea.fill, 'fill-opacity': sea.fillOpacity },
    frame.bounds(part('.tk-water'), outgoing),
    { h: H + 120, w: W + 120, x: -60, y: -60 }
  )
  const shapes = [
    water,
    reshaped({ fill: timber }, deck!, { h: DEPTH, w: deck!.w, x: deck!.x, y: middle - DEPTH / 2 }, [0, 3]),
    ...piles.flatMap(pile =>
      [-1, 1].map(side => {
        const top = { h: TOP, w: TOP, x: pile.cx - TOP / 2, y: middle + side * (DEPTH / 2 - 16) - TOP / 2 }
        return reshaped({ fill: ink, stroke: timber, 'stroke-width': 2 }, pile, top, [0, TOP / 2])
      })
    ),
    reshaped(
      { fill: getComputedStyle(sensor).fill },
      frame.bounds(sensor, outgoing),
      { h: TOP, w: TOP, x: deck!.x + deck!.w + 26, y: middle - TOP / 2 },
      [2, TOP / 2]
    )
  ]
  return { deck: deck!, shapes, water: water.mark }
}

/**
 * The view of the pier swings from the side to straight overhead and rests
 * there, then pulls back, the scale falling by a growing factor, until the
 * Earth stands whole with Portland where the pier was.
 */
export function planet({ defs, from, incoming, layer, outgoing, to, veil }: Reading): frame.Moment {
  const [x, y] = portland
  unclipCorner(defs, layer, veil)
  const earth = node('g', {}, layer)
  let copied = false
  const plan = node('g', {}, layer)
  const { deck, shapes, water } = overhead(from, outgoing, plan)
  const art = to.querySelector('.tk-globe-sea')!.parentElement
  const swing = flight(0.97, MALLET_E, FIFTH, s => sineInOut(s / 0.025) * sineInOut((1 - s) / 0.15))
  const landed = 1 - Math.log(1 + 0.03 * (NEAR - 1)) / Math.log(NEAR)
  const pull = flight(landed, MALLET_A, HIGH_A, s => s * s * sineInOut((1 - s) / 0.08))
  let turned: number | undefined
  const stand = (): void => {
    incoming.style.willChange = ''
    outgoing.style.willChange = ''
  }
  return (ms, next, last) => {
    afterwards(stand)
    // Each slide only fades, so on a layer of its own it is drawn once.
    next.style.willChange = 'opacity'
    last.style.willChange = 'opacity'
    if (!copied && ms >= RESTING) {
      openedGlobe(incoming, earth)
      copied = true
    }
    const turn = swing(ms)
    if (turn !== turned) {
      turned = turn
      for (const { mark, round, start, stop } of shapes) {
        assign(mark, {
          height: fx(lerp(start.h, stop.h, turn)),
          rx: fx(lerp(round[0], round[1], turn)),
          width: fx(lerp(start.w, stop.w, turn)),
          x: fx(lerp(start.x, stop.x, turn)),
          y: fx(lerp(start.y, stop.y, turn))
        })
      }
    }
    const pulled = pull(ms)
    const zoom = NEAR ** (1 - pulled)
    const span = (zoom - 1) / (NEAR - 1)
    const spot = `translate(${lerp(x, deck.cx, span).toFixed(2)} ${lerp(y, middle, span).toFixed(2)})`
    const about = `translate(${(-x).toFixed(3)} ${(-y).toFixed(3)})`
    plan.style.opacity = opacityOf(Math.min(sineInOut(ms / 400), 1 - clamp((pulled - 0.5) * 4)))
    water.style.opacity = opacityOf(1 - (ms - HIGH_A) / 250)
    earth.style.opacity = opacityOf(cubicOut((ms - HIGH_A + 2) / 250))
    // A clear group keeps its last place, so its lines are not laid out again.
    if (plan.style.opacity !== '0') {
      plan.setAttribute('transform', `${spot} scale(${(zoom / NEAR).toFixed(5)}) translate(${-deck.cx} ${-middle})`)
    }
    if (earth.style.opacity !== '0') earth.setAttribute('transform', `${spot} scale(${zoom.toFixed(4)}) ${about}`)
    away(art)
    last.style.opacity = opacityOf(1 - frame.move(ms, 50, 650))
    next.style.opacity = opacityOf(cubicOut((ms - 2400) / 600))
  }
}
