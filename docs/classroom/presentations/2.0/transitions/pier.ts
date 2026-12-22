/**
 * The trace lifts into the gauge on the pier. The next shot swings overhead
 * and pulls out to the globe with Portland under the pier.
 */
import { type Live, assign, clamp, cubicOut, lerp, node, sineInOut } from '@tidemark/kit/drawing'
import { bisectLeft, cumsum } from 'd3-array'

import { Scene } from '../../beats/scene.ts'
import { H, SPOT, W } from '../../stage/schemas.ts'
import { down, opacityOf, uid } from '../../stage/svg.ts'
import type { Boxed } from '../../transition/geometry.ts'
import { copyOf } from '../../transition/look.ts'
import { away, type Reading } from '../../transition/take.ts'
import { G } from '../slides/cutaway.ts'
import { fx } from '../slides/motion.ts'
import { OTHERS } from '../slides/others.ts'
import { globe } from '../slides/sphere.ts'
import { FAN, GLOBE, VIEWS } from '../slides/studies.ts'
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
 * The middle pile, which the trace lifts to.
 */
const MID = G.piles[1]
/**
 * The scale the pier is seen at from overhead, the Earth whole being one.
 */
const NEAR = 48
/**
 * The seconds into slide 4 by which its globe has opened.
 */
const OPENED = 1.8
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
 * Copies slide 4's globe into `parent` as it stands once the slide has opened,
 * drawn on a scene of its own beside the slide in `incoming`. The copy leaves
 * out the gradient washes, and its lines keep their weight at every scale.
 */
function openedGlobe(incoming: HTMLElement, parent: Element): void {
  const scene = new Scene(incoming, OTHERS, { elapsed: () => OPENED })
  scene.go(0, true)
  const art = scene.svg.querySelector('.tk-globe-sea')!.parentNode as SVGGElement
  for (const wash of art.querySelectorAll('[fill^="url"]')) wash.remove()
  const copy = copyOf(art, scene.svg, parent)
  scene.dispose()
  for (const line of copy.querySelectorAll('*')) {
    line.removeAttribute('clip-path')
    line.setAttribute('vector-effect', 'non-scaling-stroke')
  }
}

/**
 * Clips `layer` round the speaker's portrait and stamp alone, in place of the
 * whole corner box, so the water and the globe run whole up to both.
 */
function unclipCorner(defs: SVGDefsElement, layer: SVGGElement, veil: SVGSVGElement): void {
  const corner = veil.parentElement!.querySelector('.tk-corner')
  if (!corner) return layer.removeAttribute('clip-path')
  const id = uid('badge')
  const r = SPOT.r + 3.5
  let cut = `M${SPOT.cx - r} ${SPOT.cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
  const stamp = corner.querySelector<SVGRectElement>('.tk-label rect')
  if (stamp) {
    const { height, width, x, y } = stamp.getBBox()
    const k = Number(stamp.getAttribute('rx')) + 2.5
    cut += `M${x - 2.5 + k} ${y - 2.5}h${width + 5 - 2 * k}a${k} ${k} 0 0 1 ${k} ${k}v${height + 5 - 2 * k}`
      + `a${k} ${k} 0 0 1 ${-k} ${k}h${2 * k - width - 5}a${k} ${k} 0 0 1 ${-k} ${-k}v${2 * k - height - 5}`
      + `a${k} ${k} 0 0 1 ${k} ${-k}Z`
  }
  const clip = node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs)
  node('path', { 'clip-rule': 'evenodd', d: `M-80 -80H${W + 80}V${H + 80}H-80Z${cut}` }, clip)
  layer.setAttribute('clip-path', `url(#${id})`)
}

/**
 * The apricot trace becomes the sensor as the post splits into three piles.
 * The pulses at 978, 1128 and 1278 ms set their feet on the bed.
 */
export function pier({ from, layer, outgoing }: Reading): frame.Moment {
  const mark = from.querySelector('.tk-head-lab')!
  const head = frame.bounds(mark, outgoing)
  const water = node('rect', { fill: frame.BLUE, opacity: 0.24, width: W, x: 0 }, layer)
  const datum = node('path', { stroke: frame.BLUE, 'stroke-dasharray': '12 8', 'stroke-width': 2 }, layer)
  const wood = node('path', { fill: 'none', stroke: frame.INK, 'stroke-width': 12 }, layer)
  const sensor = node('circle', { fill: frame.APRICOT }, layer)
  const strikes = [978, 1128, 1278]
  return (ms, next, last) => {
    const lift = frame.move(ms, 137, 978)
    const reach = frame.move(ms, 910, 1576)
    const spread = frame.move(ms, 660, 1278)
    const x = lerp(head.cx, MID, lift)
    const y = lerp(head.cy, G.deckY, lift)
    const floor = lerp(y, G.datum, lift)
    const surf = lerp(G.bed, G.surf, frame.move(ms, 1130, 1895))
    const piles = G.piles.map((at, i) => {
      const start = lerp(x, at, spread)
      const stop = lerp(floor, G.bed, frame.move(ms, 800, strikes[i]!))
      return `M${fx(start)} ${fx(y)}V${fx(stop)}`
    })
    const arm = lerp(x, G.sensor.x, reach)
    const deck = `M${fx(lerp(x, G.deck[0], spread))} ${fx(y)}H${fx(arm)}`
    const end = lerp(y, G.sensor.y, reach)
    away(mark)
    frame.dot(sensor, arm, end, lerp(head.w / 2, 14, lift))
    wood.setAttribute('d', piles.join('') + deck + `V${fx(end)}`)
    datum.setAttribute('d', `M${fx(lerp(x, 80, spread))} ${fx(floor)}H${fx(lerp(x, 1520, spread))}`)
    water.setAttribute('y', fx(surf))
    water.setAttribute('height', fx(G.bed - surf))
    last.style.transform = `translateY(${down(50 * frame.move(ms, 0, 1080))})`
    last.style.opacity = opacityOf(1 - frame.move(ms, 96, 912))
    next.style.opacity = opacityOf(frame.move(ms, 720, 1560))
    layer.style.opacity = opacityOf(1 - frame.move(ms, 1895, 2330))
  }
}

/**
 * The view of the pier swings from the side to straight overhead and rests
 * there, then pulls back, the scale falling by a growing factor, until the
 * Earth stands whole with Portland where the pier was.
 */
export function planet({ defs, from, incoming, layer, outgoing, to, veil }: Reading): frame.Moment {
  const center = H / 2
  const [x, y] = globe(VIEWS[0]!, GLOBE.r)(...FAN[1]!)
  const part = (selector: string): Element => from.querySelector(selector)!
  const [deck, ...piles] = [...from.querySelectorAll('rect.tk-wood')].map(wood => frame.bounds(wood, outgoing))
  const sensor = part('rect.tk-gauge')
  const sea = getComputedStyle(part('.tk-water'))
  const ink = getComputedStyle(part('text.tk-label')).fill
  const timber = getComputedStyle(part('rect.tk-wood')).fill
  unclipCorner(defs, layer, veil)
  const earth = node('g', {}, layer)
  openedGlobe(incoming, earth)
  const plan = node('g', {}, layer)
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
    reshaped({ fill: timber }, deck!, { h: DEPTH, w: deck!.w, x: deck!.x, y: center - DEPTH / 2 }, [0, 3]),
    ...piles.flatMap(pile =>
      [-1, 1].map(side => {
        const top = { h: TOP, w: TOP, x: pile.cx - TOP / 2, y: center + side * (DEPTH / 2 - 16) - TOP / 2 }
        return reshaped({ fill: ink, stroke: timber, 'stroke-width': 2 }, pile, top, [0, TOP / 2])
      })
    ),
    reshaped(
      { fill: getComputedStyle(sensor).fill },
      frame.bounds(sensor, outgoing),
      { h: TOP, w: TOP, x: deck!.x + deck!.w + 26, y: center - TOP / 2 },
      [2, TOP / 2]
    )
  ]
  const art = to.querySelector('.tk-globe-sea')!.parentElement
  const swing = flight(0.97, MALLET_E, FIFTH, s => sineInOut(s / 0.025) * sineInOut((1 - s) / 0.15))
  const landed = 1 - Math.log(1 + 0.03 * (NEAR - 1)) / Math.log(NEAR)
  const pull = flight(landed, MALLET_A, HIGH_A, s => s * s * sineInOut((1 - s) / 0.08))
  return (ms, next, last) => {
    const turn = swing(ms)
    for (const { mark, round, start, stop } of shapes) {
      assign(mark, {
        height: fx(lerp(start.h, stop.h, turn)),
        rx: fx(lerp(round[0], round[1], turn)),
        width: fx(lerp(start.w, stop.w, turn)),
        x: fx(lerp(start.x, stop.x, turn)),
        y: fx(lerp(start.y, stop.y, turn))
      })
    }
    const pulled = pull(ms)
    const zoom = NEAR ** (1 - pulled)
    const span = (zoom - 1) / (NEAR - 1)
    const spot = `translate(${lerp(x, deck!.cx, span).toFixed(2)} ${lerp(y, center, span).toFixed(2)})`
    plan.setAttribute(
      'transform',
      `${spot} scale(${(zoom / NEAR).toFixed(5)}) translate(${-deck!.cx} ${-center})`
    )
    earth.setAttribute('transform', `${spot} scale(${zoom.toFixed(4)}) translate(${-x.toFixed(3)} ${-y.toFixed(3)})`)
    plan.style.opacity = opacityOf(Math.min(sineInOut(ms / 400), 1 - clamp((pulled - 0.5) * 4)))
    water.mark.style.opacity = opacityOf(1 - (ms - HIGH_A) / 250)
    earth.style.opacity = opacityOf(cubicOut((ms - HIGH_A + 2) / 250))
    away(art)
    last.style.opacity = opacityOf(1 - frame.move(ms, 50, 650))
    next.style.opacity = opacityOf(cubicOut((ms - 2400) / 600))
  }
}
