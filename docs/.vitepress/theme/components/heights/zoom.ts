import * as svg                     from '@tidemark/kit/drawing'
import { usePreferredReducedMotion } from '@vueuse/core'
import { type InjectionKey, type Ref, inject, provide, ref, watch } from 'vue'

import { PINNED, RINGED } from './coast.tsx'
import { framed }         from './frame.ts'
import type { Reading }   from './reading.ts'

/**
 * Whether the widget stands zoomed into a gauge's drawing or out on the
 * coast's map, and the way in: a pin or the Menu names a gauge, its pass is
 * read, and the frame zooms in once it has landed, so the drawing never opens
 * on the pass of the gauge before.
 */
export interface Zoom {
  open : Ref<boolean>
  go   : (reading: Reading, key: string) => Promise<void>
}

const ZOOM: InjectionKey<Zoom> = Symbol('zoom')

/**
 * Opens the zoom the strip's Menu and the frame below it share.
 */
export function provideZoom(): Zoom {
  const open = ref(false)
  const go = async (reading: Reading, key: string): Promise<void> => {
    if (key !== reading.station.value || reading.failed.value) await reading.pick(key)
    if (reading.station.value === key && !reading.failed.value) open.value = true
  }
  const zoom = { go, open }
  provide(ZOOM, zoom)
  return zoom
}

/**
 * The zoom the widget around shares.
 */
export const useZoom = (): Zoom => inject(ZOOM)!

/**
 * Whether a press `event` on the zoomed frame `box` lands off the drawing,
 * meaning off the disc, the readout and the bins, and the rows of
 * uncertainties across the foot.
 */
export function offDrawing(box: HTMLElement, reading: Reading, event: MouseEvent): boolean {
  const frame  = box.getBoundingClientRect()
  const [x, y] = [event.clientX - frame.left, event.clientY - frame.top]
  const laid   = framed(frame.width, 1, reading.reach.value)
  const disc   = svg.distance([laid.cx, laid.cy], [x, y]) <= laid.r + 8
  const bins   = x >= laid.left && x <= laid.right && y >= laid.read[1]
  return !(disc || bins || y >= laid.rows)
}

/**
 * Where each part of the zoom sets off and lands within the run, in
 * milliseconds from the map: the camera over the site's settle, the drawing's
 * ground a stagger in, the map fading two staggers in and landing a stagger
 * after the camera, the carried ring and pin handing over to the drawing's
 * own over the camera's last stagger, then the rings, the samples as the
 * camera lands, and the reading a stagger after, landing at the site's travel,
 * each of the last three over the site's enter.
 */
const { enter, fade, settle, stagger, travel } = svg.DURATIONS
const STAGES = {
  camera  : [0, settle],
  fades   : [2 * stagger, settle + stagger],
  ground  : [stagger, stagger + enter],
  hand    : [settle - stagger, settle],
  reading : [settle + stagger, travel],
  rings   : [settle - stagger, settle - stagger + enter],
  samples : [settle, settle + enter]
} as const

type Stage = keyof typeof STAGES
type Track = [Element, Keyframe[]]

/**
 * How many moments of the camera the run writes as keyframes, so the zoom
 * grows by the same factor in each.
 */
const MOMENTS = 16

/**
 * What the carry reads off the frame at rest: the held gauge's pin on the
 * map, where the drawing's gauge stands, its pin's radius and its reach
 * ring's, and the corner the drawing stands at, all in the frame's pixels.
 */
interface Rest {
  center : svg.Point
  corner : svg.Point
  dot    : number
  pin    : svg.Point
  reach  : number
}

/**
 * The parts inside `root` the zoom names `part`.
 */
const all = (root: Element, part: string): Element[] => [...root.querySelectorAll(`[data-zoom='${part}']`)]

/**
 * The part of the carrier in `box` named `part`.
 */
const carried = (box: Element, part: string): Element => box.querySelector(`[data-carry='${part}']`)!

/**
 * A part's keyframes over a run `total` long, holding `from` until `stage`
 * sets off and easing on the site's glide to `to` as it lands.
 */
const staged = ([start, end]: readonly [number, number], total: number, from: Keyframe, to: Keyframe): Keyframe[] => [
  { ...from, offset: 0 },
  { ...from, easing: svg.EASED, offset: start / total },
  { ...to, offset: end / total },
  { ...to, offset: 1 }
]

/**
 * A part's keyframes across the stage `stage` of the zoom.
 */
const at = (stage: Stage, from: Keyframe, to: Keyframe): Keyframe[] => staged(STAGES[stage], travel, from, to)

/**
 * The point (`x`, `y`) as an origin, and a move by it, in pixels.
 */
const px    = (x: number, y: number): string => `${svg.fmt(x)}px ${svg.fmt(y)}px`
const moved = (x: number, y: number): string => `translate(${svg.fmt(x)}px, ${svg.fmt(y)}px)`

/**
 * The camera's keyframes, the moment a share `f` of the way along the site's
 * sine written by `pose`, held from the camera's landing to the run's end.
 */
function camera(pose: (f: number) => Keyframe): Keyframe[] {
  const span  = STAGES.camera[1] / travel
  const moves = Array.from({ length: MOMENTS + 1 }, (_, k) => ({ ...pose(svg.sineInOut(k / MOMENTS)), offset: k / MOMENTS * span }))
  return [...moves, { ...moves.at(-1)!, offset: 1 }]
}

/**
 * Where the held gauge's mark stands a share `f` of the way through the
 * camera, straight from the pin to the drawing's gauge.
 */
const markAt = ({ center, pin }: Rest, f: number): svg.Point => [svg.lerp(pin[0], center[0], f), svg.lerp(pin[1], center[1], f)]

/**
 * The carried ring's or pin's keyframes `keys` seen until the hand-over and
 * fading out across it as the drawing's own fade in beneath.
 */
function handing(keys: Keyframe[]): Keyframe[] {
  const [start, end] = STAGES.hand.map(ms => ms / travel) as [number, number]
  return keys.map(key => ({ ...key, opacity: svg.clamp(1 - (key.offset! - start) / (end - start)) }))
}

/**
 * Every part's keyframes for the zoom from the map to the drawing `shown`
 * within the frame `box`, read at rest as `rest`. One camera carries the map
 * and the drawing held where the camera sets it down, so the drawing grows
 * from the pin as the coast around it does, the zoom scaling the held ring
 * into the drawing's reach ring and every other pin keeping its size as the
 * talk's marks do, while the map fades. The held ring and pin travel in the
 * carrier and hand over to the drawing's own, and the rings, the samples,
 * and the reading arrive after in turn.
 */
function choreography(box: HTMLElement, shown: HTMLElement, rest: Rest): Track[] {
  const { center, corner, dot, pin, reach } = rest
  const zoom    = reach / RINGED
  const grown   = (f: number): number => zoom ** f
  const map     = all(box, 'map')[0]!
  const mapped  = camera(f => {
    const [x, y] = markAt(rest, f)
    return { transform: `${moved(x - pin[0], y - pin[1])} scale(${grown(f).toFixed(4)})`, transformOrigin: px(...pin) }
  })
  const lens    = camera(f => {
    const [x, y] = markAt(rest, f)
    return {
      opacity         : 1,
      transform       : `${moved(x - center[0], y - center[1])} scale(${(grown(f) / zoom).toFixed(4)})`,
      transformOrigin : px(center[0] - corner[0], center[1] - corner[1])
    }
  })
  const kept    = camera(f => ({ transform: `scale(${(1 / grown(f)).toFixed(4)})` }))
  const ringed  = camera(f => ({ r: `${svg.fmt(RINGED * grown(f))}px`, transform: moved(...markAt(rest, f)) }))
  const pinned  = camera(f => ({ r: `${svg.fmt(svg.lerp(PINNED, dot, f))}px`, transform: moved(...markAt(rest, f)) }))
  const arrive  = (stage: Stage) => (part: Element): Track => [part, at(stage, { opacity: 0 }, { opacity: 1 })]
  return [
    [map, mapped],
    [map, at('fades', { opacity: 1 }, { opacity: 0 })],
    ...all(box, 'label').map((part): Track => [part, staged([0, fade], travel, { opacity: 1 }, { opacity: 0 })]),
    ...all(box, 'held').map((part): Track => [part, [{ opacity: 0 }, { opacity: 0 }]]),
    ...all(box, 'pin').map((part): Track => [part, kept]),
    [shown, lens],
    [carried(box, 'carrier'), [{ opacity: 1 }, { opacity: 1 }]],
    [carried(box, 'ring'), handing(ringed)],
    [carried(box, 'dot'), handing(pinned)],
    ...['reach', 'mark'].flatMap(part => all(shown, part)).map(arrive('hand')),
    ...(['ground', 'rings', 'samples', 'reading'] as const).flatMap(stage => all(shown, stage).map(arrive(stage)))
  ]
}

/**
 * The crossfade a reader who prefers reduced motion meets in place of the
 * zoom, the map and the drawing trading places over the site's fade with
 * nothing travelling.
 */
const crossfade = (box: HTMLElement, shown: HTMLElement): Track[] => [
  [all(box, 'map')[0]!, [{ opacity: 1 }, { opacity: 0 }]],
  [shown, [{ opacity: 0 }, { opacity: 1 }]]
]

/**
 * Reads the frame `box` at rest: the held gauge's pin from the map's own
 * places `pin`, and the drawing's gauge and reach ring off the page, the
 * drawing `shown` standing untransformed at rest.
 */
function rested(box: HTMLElement, shown: HTMLElement, pin: svg.Point): Rest {
  const frame        = box.getBoundingClientRect()
  const [mark, ring] = ['mark', 'reach'].map(part => all(shown, part)[0]!.getBoundingClientRect())
  const card         = shown.getBoundingClientRect()
  return {
    center : [mark!.left + mark!.width / 2 - frame.left, mark!.top + mark!.height / 2 - frame.top],
    corner : [card.left - frame.left, card.top - frame.top],
    dot    : mark!.width / 2,
    pin,
    reach  : ring!.width / 2
  }
}

/**
 * Runs the zoom between the map and the drawing `shown` in the frame
 * `box` each time `open` turns, on the browser's own animation of each part,
 * so no frame of it runs a line of the page's script. Every part plays one
 * run together, which a turn mid-run sends back the way it came from where it
 * stands. A run from rest reads the frame afresh, and once a run lands every
 * part drops its animation to the resting look, which matches the run's end.
 * A held gauge changed mid-run sets the run on the new pin from the same
 * moment.
 */
export function useCarry(
  open  : Ref<boolean>,
  box   : Ref<HTMLElement | undefined>,
  shown : Ref<HTMLElement | undefined>,
  pin   : () => svg.Point
): void {
  const motion = usePreferredReducedMotion()
  let running: Animation[] = []
  const land = (): void => {
    for (const one of running) one.cancel()
    running = []
  }
  const start = (forward: boolean, from?: number): void => {
    land()
    const reduced = motion.value === 'reduce'
    const total   = reduced ? fade : travel
    const tracks  = reduced ? crossfade(box.value!, shown.value!) : choreography(box.value!, shown.value!, rested(box.value!, shown.value!, pin()))
    running = tracks.map(([part, keys]) => part.animate(keys, { duration: total, fill: 'both' }))
    for (const one of running) {
      one.currentTime  = from ?? (forward ? 0 : total)
      one.playbackRate = forward ? 1 : -1
    }
    running[0]!.onfinish = land
  }
  const moving = (): boolean => running[0]?.playState === 'running'
  watch(open, now => {
    if (!moving()) return start(now)
    for (const one of running) one.playbackRate = now ? 1 : -1
  }, { flush: 'post' })
  watch(pin, () => {
    if (moving()) start(running[0]!.playbackRate > 0, Number(running[0]!.currentTime))
  }, { flush: 'post' })
}
