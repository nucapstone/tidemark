/**
 * The speaker's corner: each speaker's drawn portrait in its circle, the rings
 * printed from the voice around it, the stamp naming the speaker, and the
 * entrance a speaker makes the first time they speak.
 */
import { clamp, cubicInOut, cubicOut, node }               from '@tidemark/kit/drawing'
import { type UseResizeObserverReturn, useResizeObserver } from '@vueuse/core'

import * as loop                   from '../beats/loop.ts'
import * as schemas                from '../stage/schemas.ts'
import { setHundredths, uid }      from '../stage/svg.ts'
import { STAMP, chip }             from '../stage/type.ts'
import { PORTRAITS, type Speaker } from './portraits.ts'
import * as rings                  from './rings.ts'

/**
 * An entrance under way: when the speaker lands, on the corner's clock, who
 * and, where a speaker stands there already, when they started to leave.
 */
interface Entry {
  land   : number
  leave  : number | null
  person : Speaker
}

/**
 * How a speaker comes into the corner the first time they speak, Gathered:
 * rings close in on the rim from all round, and the portrait forms where they
 * meet, posed from `lead` seconds before the speaker lands to `tail` after,
 * the stamp coming out `chip` seconds after the landing, and run back as a
 * speaker leaves for the next, in `exit` seconds.
 */
export const ENTRANCE = { chip: 0.15, exit: 0.5, lead: 1.1, tail: 0.55 } as const

/**
 * The canvas the rings are drawn on inside `frame`, set over the box they are
 * drawn in on the stage.
 */
function canvasIn(frame: HTMLElement): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { className: 'tk-rings' })
  const { height, left, top, width } = rings.CANVAS
  Object.assign(canvas.style, {
    height : `${height / schemas.H * 100}%`,
    left   : `${left / schemas.W * 100}%`,
    top    : `${top / schemas.H * 100}%`,
    width  : `${width / schemas.W * 100}%`
  })
  frame.append(canvas)
  return canvas
}

/**
 * The corner on one frame: the portrait in its circle, the rings printed from
 * the voice around it, and the stamp naming the speaker.
 */
export class Corner implements loop.Framed {
  /** The clock the corner runs on, in seconds, which an entrance lands by. */
  clock = 0
  /** The person standing in the corner now. */
  person : Speaker | null = null
  /** The recorded or live voice the rings follow. */
  voice  : rings.Voice | null   = null

  readonly svg : SVGSVGElement

  readonly #body    : SVGGElement
  readonly #canvas  : HTMLCanvasElement
  #entry            : Entry | null = null
  readonly #extras  : SVGCircleElement[]
  readonly #label   : SVGGElement
  readonly #last    = new Int16Array(10).fill(-1)
  readonly #moves   : Record<'from' | 'size' | 'slide' | 'to', SVGTransform>
  readonly #observer: UseResizeObserverReturn
  readonly #photo   : SVGImageElement
  readonly #rim     : SVGCircleElement
  readonly #rings   = new rings.Printing()
  #shown            = { alpha: 1, size: 1 }
  #tuck             = [0, 0]

  constructor(frame: HTMLElement, externalClock = false) {
    const { cx, cy, r } = schemas.SPOT
    this.#canvas = canvasIn(frame)
    this.svg     = node('svg', { 'aria-hidden': 'true', 'class': 'tk-corner', 'viewBox': schemas.VIEW_BOX })
    const clip   = uid('face')
    const grown  = `translate(${cx} ${cy}) scale(${rings.UNITS.toFixed(3)})`
    frame.append(this.svg)
    node('circle', { cx, cy, r }, node('clipPath', { id: clip }, node('defs', {}, this.svg)))
    const extras = node('g', { transform: grown }, this.svg)
    this.#extras = Array.from({ length: 4 }, () =>
      node('circle', { class: 'tk-ring', r: 56, style: 'opacity: 0' }, extras))
    this.#body = node('g', {}, this.svg)
    node('circle', { class: 'tk-face', cx, cy, r }, this.#body)
    this.#photo = node('image', {
      'clip-path'           : `url(#${clip})`,
      'height'              : 2 * r,
      'preserveAspectRatio' : 'xMidYMid slice',
      'width'               : 2 * r,
      'x'                   : cx - r,
      'y'                   : cy - r
    }, this.#body)
    this.#rim   = node('circle', { class: 'tk-rim', cx, cy, r: r + 1 }, this.#body)
    this.#label = node('g', { class: 'tk-label' }, this.svg)
    const moved = (): SVGTransform => this.svg.createSVGTransform()
    this.#moves = { from: moved(), size: moved(), slide: moved(), to: moved() }
    for (const move of [this.#moves.to, this.#moves.size, this.#moves.from]) {
      this.#body.transform.baseVal.appendItem(move)
    }
    this.#label.transform.baseVal.appendItem(this.#moves.slide)
    this.#moves.to.setTranslate(cx, cy)
    this.#moves.from.setTranslate(-cx, -cy)
    this.#observer = useResizeObserver(this.#canvas, () => this.#rings.fit(this.#canvas))
    this.restyle()
    if (!externalClock) loop.add(this)
  }

  /**
   * Whether a speaker stands in the corner now, neither on the way in nor out.
   */
  get showing(): boolean {
    return this.person !== null && this.#entry === null
  }

  dispose(): void {
    loop.drop(this)
    this.#observer.stop()
    this.#canvas.remove()
    this.svg.remove()
  }

  /**
   * Brings `person` in by the entrance, landing at `land` on the corner's
   * clock, and hidden until the entrance starts. From `leave`, where given,
   * the speaker standing there leaves first by the same motion run back.
   */
  enter(person: Speaker, land: number, leave: number | null = null): void {
    if (loop.paused()) {
      this.set(person)
      return
    }
    this.#entry = { land, leave, person }
    if (leave === null) this.set(person)
    this.#entering(this.clock)
  }

  /** Fades the portrait and the rings together as the closing cue plays. */
  fade(alpha: number): void {
    const opacity = String(alpha)
    if (this.svg.style.opacity === opacity) return
    this.svg.style.opacity     = opacity
    this.#canvas.style.opacity = opacity
  }

  frame(now: number): void {
    this.clock = now / 1000
    if (this.#entry) this.#entering(this.clock)
    this.voice?.read()
    this.#rings.draw(this.#canvas, now, this.voice, this.#shown)
  }

  /** Clears the old voice and entrance when the recording jumps to a new moment. */
  reset(): void {
    this.settle()
    this.voice = null
    this.#rings.reset()
  }

  /**
   * Reads the rings' colors afresh from the stage's scheme.
   */
  restyle(): void {
    this.#rings.tint(getComputedStyle(this.#rim).stroke)
  }

  /**
   * Sets `person` in the corner at rest, their portrait in the circle and their
   * name on the stamp.
   */
  set(person: Speaker): void {
    if (this.person === person) return
    this.person = person
    this.#photo.setAttribute('href', PORTRAITS[person])
    this.#label.replaceChildren()
    const name = `${person[0]!.toUpperCase()}${person.slice(1)}`
    chip(this.#label, 'stamp', STAMP.right, schemas.SPOT.cy, name, STAMP.drawn)
    // The stamp comes out from behind the circle, starting two thirds of the way back toward its middle.
    const box        = this.#label.getBBox()
    const { cx, cy } = schemas.SPOT
    const [mx, my]   = [box.x + box.width / 2, box.y + box.height / 2]
    this.#tuck       = box.width ? [(cx - mx) * 0.66, (cy - my) * 0.66] : [0, 0]
  }

  /**
   * Sets the portrait and the stamp inside `into`, the rings stilled, handing
   * back what puts them in their place again.
   */
  sink(into: Element): () => void {
    const [parent, next] = [this.svg.parentNode!, this.svg.nextSibling]
    into.append(this.svg)
    this.#canvas.style.visibility = 'hidden'
    return () => {
      parent.insertBefore(this.svg, next?.parentNode === parent ? next : null)
      this.#canvas.style.visibility = ''
    }
  }

  /**
   * Ends an entrance at once, the speaker it brings standing at rest.
   */
  settle(): void {
    const entry = this.#entry
    if (!entry) return
    this.#entry = null
    this.set(entry.person)
    this.#rest()
  }

  /**
   * The stamp `share` of the way out from behind the circle to its place,
   * fading in as it comes.
   */
  #chip(share: number): void {
    const out = cubicOut(share)
    this.#moves.slide.setTranslate(this.#tuck[0]! * (1 - out), this.#tuck[1]! * (1 - out))
    setHundredths(this.#label, 'opacity', out, this.#last, 1)
  }

  /**
   * Draws the entrance under way at `at` on the corner's clock: the speaker
   * standing there leaving first where one is, then the new one's rings
   * closing in and the portrait forming, held hidden until the entrance
   * starts, and the speaker set at rest once it ends.
   */
  #entering(at: number): void {
    const entry = this.#entry!
    if (entry.leave !== null) {
      const share = (at - entry.leave) / ENTRANCE.exit
      if (share < 1) {
        this.#chip(1 - clamp(share / 0.3))
        this.#pose(-ENTRANCE.lead * cubicInOut((share - 0.2) / 0.8))
        return
      }
      entry.leave = null
      this.set(entry.person)
    }
    const since = at - entry.land
    if (since < -ENTRANCE.lead) {
      this.#place(1, 0)
      this.#chip(0)
    } else if (since > ENTRANCE.tail) {
      this.#entry = null
      this.#rest()
    } else {
      this.#pose(since)
      this.#chip(clamp((since - ENTRANCE.chip) / 0.4))
    }
  }

  /**
   * The body sized `size` about the circle's middle, at `alpha`.
   */
  #place(size: number, alpha: number): void {
    this.#moves.size.setScale(size, size)
    this.#shown.size  = size
    this.#shown.alpha = alpha
    setHundredths(this.#body, 'opacity', alpha, this.#last, 0)
  }

  /**
   * The entrance `since` seconds after the speaker lands: four rings closing in
   * on the rim one after another, and the portrait forming where they meet.
   */
  #pose(since: number): void {
    const at = since + ENTRANCE.lead
    for (let index = 0; index < this.#extras.length; index++) {
      const ring  = this.#extras[index]!
      const share = clamp((at - 0.12 * index) / 0.72)
      const alpha = share > 0 && share < 1 ? 0.9 * Math.sin(Math.PI * share) ** 0.5 : 0
      if (alpha > 0) ring.r.baseVal.value = 118 - 62 * cubicInOut(share)
      setHundredths(ring, 'stroke-width', 1.6 + 1.2 * share, this.#last, 2 + 2 * index)
      setHundredths(ring, 'opacity', alpha, this.#last, 3 + 2 * index)
    }
    const form = clamp((at - 0.8) / 0.3)
    this.#place(0.9 + 0.1 * cubicOut(form), cubicOut(form))
  }

  /**
   * Sets the portrait and the stamp at rest, whole and in place, every ring of
   * the entrance gone.
   */
  #rest(): void {
    this.#place(1, 1)
    this.#chip(1)
    for (const [index, ring] of this.#extras.entries()) {
      setHundredths(ring, 'stroke-width', 0, this.#last, 2 + 2 * index)
      setHundredths(ring, 'opacity', 0, this.#last, 3 + 2 * index)
    }
  }
}
