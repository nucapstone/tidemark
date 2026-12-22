/**
 * Slide 2's gauge grows into the pier. The next shot swings overhead and pulls
 * out to the globe with Portland under the pier.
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
  const copy = copyOf(art, scene.svg, parent)
  scene.dispose()
  for (const wash of copy.querySelectorAll('[fill^="url"]')) wash.remove()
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
    const k = stamp.rx.baseVal.value + 2.5
    cut += `M${x - 2.5 + k} ${y - 2.5}h${width + 5 - 2 * k}a${k} ${k} 0 0 1 ${k} ${k}v${height + 5 - 2 * k}`
      + `a${k} ${k} 0 0 1 ${-k} ${k}h${2 * k - width - 5}a${k} ${k} 0 0 1 ${-k} ${-k}v${2 * k - height - 5}`
      + `a${k} ${k} 0 0 1 ${k} ${-k}Z`
  }
  const clip = node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs)
  node('path', { 'clip-rule': 'evenodd', d: `M-80 -80H${W + 80}V${H + 80}H-80Z${cut}` }, clip)
  layer.setAttribute('clip-path', `url(#${id})`)
}

/**
 * The gauge slide 2 closes on lifts out and grows, seating its datum on the
 * pier's as that datum runs out to its whole width. Its post stands as the
 * middle pile on the pulse at 978 ms, the other two split off it by 1128 and
 * 1278 ms, and the sensor seats on the arm's end.
 */
export function pier({ from, layer, outgoing }: Reading): frame.Moment {
  const art    = from.querySelector('[data-mark=gauge]')!
  const post   = frame.bounds(art.querySelector('[data-close=post]')!, outgoing)
  const datum  = frame.bounds(art.querySelector('[data-close=datum]')!, outgoing)
  const sensor = frame.bounds(art.querySelector('[data-close=sensor]')!, outgoing)
  // The scale that sets the sensor at the deck's height once the datum is on the pier's.
  const grown   = (G.datum - G.deckY) / (datum.cy - sensor.cy)
  const water   = node('rect', { fill: frame.BLUE, width: W, x: 0 }, layer)
  const level   = node('path', { stroke: frame.BLUE, 'stroke-dasharray': '12 8', 'stroke-width': 2 }, layer)
  const wood    = node('path', { fill: 'none', stroke: frame.INK, 'stroke-width': 12 }, layer)
  const seated  = node('circle', { fill: frame.APRICOT }, layer)
  const carried = node('g', { class: 'tk-board-type tk-readers' }, layer)
  carried.append(art.cloneNode(true))
  return (ms, next, last) => {
    const lift  = frame.move(ms, 137, 978)
    const left  = frame.move(ms, 978, 1128)
    const right = frame.move(ms, 1128, 1278)
    const seat  = frame.move(ms, 1278, 1576)
    const shown = frame.move(ms, 978, 1118)
    const x     = lerp(post.cx, MID, lift)
    const top   = lerp(post.y, G.deckY, lift)
    const foot  = lerp(post.y + post.h, G.bed, lift)
    const piles = [x, lerp(x, G.piles[0], left), lerp(x, G.piles[2], right)]
    const reach = lerp(x, G.sensor.x, right)
    const drop  = lerp(top, G.sensor.y, right)
    const deck  = `M${fx(lerp(x, G.deck[0], right))} ${fx(top)}H${fx(reach)}V${fx(drop)}`
    const half  = lerp(datum.w / 2, 720, lift)
    const start = lerp(datum.cx, W / 2, lift) - half
    const tx    = lerp(0, MID - post.cx * grown, lift)
    const ty    = lerp(0, G.datum - datum.cy * grown, lift)
    const surf  = lerp(G.datum, G.surf, frame.move(ms, 1576, 1895))
    away(art)
    carried.setAttribute('transform', `translate(${fx(tx)} ${fx(ty)}) scale(${lerp(1, grown, lift).toFixed(4)})`)
    carried.style.opacity = opacityOf(1 - shown)
    wood.setAttribute('d', piles.map(at => `M${fx(at)} ${fx(top)}V${fx(foot)}`).join('') + deck)
    wood.style.opacity = opacityOf(lift)
    level.setAttribute('d', `M${fx(start)} ${fx(lerp(datum.cy, G.datum, lift))}h${fx(2 * half)}`)
    level.style.opacity = opacityOf(lift)
    frame.dot(seated, lerp(MID, G.sensor.x, seat), lerp(G.deckY, G.sensor.y, seat), 14)
    seated.style.opacity = opacityOf(shown)
    water.setAttribute('y', fx(surf))
    water.setAttribute('height', fx(G.bed - surf))
    water.style.opacity = opacityOf(0.24 * frame.move(ms, 1576, 1640))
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
  const foot = getComputedStyle(part('.tk-growth')).fill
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
        return reshaped({ fill: foot, stroke: timber, 'stroke-width': 2 }, pile, top, [0, TOP / 2])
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
