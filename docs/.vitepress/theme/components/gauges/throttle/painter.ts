import { lerp } from '@tidemark/kit/drawing'
import { ref } from 'vue'

import type { Flow, Packet } from './flow.ts'
import { TOY, seconds, whole } from './pace.ts'

/** The layout a width gives the plate. */
export interface Laid {
  doorX  : number
  hostX  : number
  narrow : boolean
  pitch  : number
  seatX  : number
  width  : number
  y0     : number
  y1     : number
}

/** How stiffly the drawn door follows what the host takes, per second. */
const DOOR = 5
/** How stiffly a dot follows its place in the toy, per second, damped so it never overshoots. */
const SPRING = 11
/** How quickly a dot shrinks away or grows back, per second. */
const GROW = 9

/**
 * Where one request's dot heads on the plate: out of its seat, across its
 * lane, or back in an arc when refused.
 */
const placeOf = (one: Packet, { doorX, hostX, pitch, seatX, y0 }: Laid): [number, number] => {
  const laneY  = (lane: number): number => y0 + (lane + 0.5) * pitch
  const seatY  = laneY(one.seat)
  const leave  = one.live ? Math.max(one.leave, 0) : 0
  const across = one.live ? one.share : 0
  const homing = one.back ? Math.min(one.share * 4, 1) : leave
  const toX    = across > 0
    ? lerp(doorX, hostX, across)
    : lerp(seatX, doorX, one.back ? 0 : leave)
  return [toX, lerp(seatY, laneY(one.lane), homing)]
}

/** Moves `node` to `y` and sets it `height` tall, none where the height falls below zero. */
const setRect = (node: SVGRectElement | undefined, y: number, height: number): void => {
  if (!node) return
  node.y.baseVal.value      = y
  node.height.baseVal.value = Math.max(height, 0)
}

/**
 * The persistent nodes of the plate and the springs they are drawn on, kept
 * in place from frame to frame so nothing is built per frame: each dot eases
 * toward its place and shrinks away rather than vanish, and the door swings to
 * its new opening.
 *
 * Args:
 *   flow : The toy fetch the nodes draw.
 */
export class Painter {
  readonly band      = ref<SVGRectElement>()
  readonly bar       = ref<SVGRectElement>()
  readonly dots      = ref<SVGCircleElement[]>([])
  readonly jawBottom = ref<SVGRectElement>()
  readonly jawTop    = ref<SVGRectElement>()
  readonly waiting   = ref<SVGTextElement>()
  placed = false

  readonly #flow   : Flow
  readonly #drawnX : Float64Array
  readonly #drawnY : Float64Array
  readonly #shown  : Float64Array
  readonly #speedX : Float64Array
  readonly #speedY : Float64Array
  #opening = TOY.opening
  #swing   = 0
  #written = -1

  constructor(flow: Flow) {
    const count  = flow.pool.length
    this.#flow   = flow
    this.#drawnX = new Float64Array(count)
    this.#drawnY = new Float64Array(count)
    this.#speedX = new Float64Array(count)
    this.#speedY = new Float64Array(count)
    this.#shown  = new Float64Array(count).fill(1)
  }

  /** Paints the plate at `laid` after `step` seconds, a spring stepping at most a thirtieth of a second so a first paint or a slow frame never throws it. */
  paint(laid: Laid, step = 1): void {
    const delta = Math.min(step, 1 / 30)
    this.#door(laid, delta)
    for (const [at, one] of this.#flow.pool.entries()) this.#dot(at, one, laid, delta)
    this.placed = true
    this.#wait()
  }

  #door({ pitch, y0, y1 }: Laid, delta: number): void {
    const flow = this.#flow
    this.#swing   += (DOOR * DOOR * (Math.min(whole(flow.pace.taking), TOY.opening) - this.#opening) - 2 * DOOR * this.#swing) * delta
    this.#opening += this.#swing * delta
    const mid   = (y0 + y1) / 2
    const half  = this.#opening * pitch / 2
    const share = flow.closed ? Math.min(flow.left / Math.max(flow.pace.closed - flow.closedFrom, 0.001), 1) : 0
    setRect(this.jawTop.value, y0, mid - half - y0)
    setRect(this.jawBottom.value, mid + half, y1 - mid - half)
    setRect(this.band.value, mid - half, half * 2)
    setRect(this.bar.value, mid - half * share, half * 2 * share)
  }

  #dot(at: number, one: Packet, laid: Laid, delta: number): void {
    const dot = this.dots.value[at]
    if (!dot) return
    const [toX, toY] = placeOf(one, laid)
    const drawnX = this.#drawnX
    const drawnY = this.#drawnY
    if (!this.placed) { drawnX[at] = toX; drawnY[at] = toY }
    // A dot whose place jumps across the plate, as one answered at the host
    // returns to its seat, shrinks away where it stands and grows again there.
    const far = Math.hypot(toX - drawnX[at]!, toY - drawnY[at]!) > (laid.hostX - laid.doorX) * 0.4 && !one.back
    if (far && this.#shown[at]! < 0.04) {
      drawnX[at]       = toX
      drawnY[at]       = toY
      this.#speedX[at] = 0
      this.#speedY[at] = 0
    } else if (!far) {
      this.#speedX[at]! += (SPRING * SPRING * (toX - drawnX[at]!) - 2 * SPRING * this.#speedX[at]!) * delta
      this.#speedY[at]! += (SPRING * SPRING * (toY - drawnY[at]!) - 2 * SPRING * this.#speedY[at]!) * delta
      drawnX[at]!       += this.#speedX[at]! * delta
      drawnY[at]!       += this.#speedY[at]! * delta
    }
    this.#shown[at]! += ((far ? 0 : 1) - this.#shown[at]!) * Math.min(delta * GROW, 1)
    dot.cx.baseVal.value = drawnX[at]!
    dot.cy.baseVal.value = drawnY[at]!
    dot.r.baseVal.value  = (laid.narrow ? 4.5 : 6) * this.#shown[at]!
    dot.classList.toggle('fill-apricot-shown', one.back)
    dot.classList.toggle('fill-seacaller-shown', !one.back)
  }

  #wait(): void {
    const flow   = this.#flow
    const tenths = flow.closed ? Math.round(flow.left * 10) : -1
    if (tenths === this.#written || !this.waiting.value) return
    this.waiting.value.textContent = flow.closed ? `closed ${seconds(flow.left)}` : ''
    this.#written = tenths
  }
}
