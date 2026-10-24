/**
 * A slide on the stage in beats: its drawing, the parts that wait for a beat,
 * and the frames that move it between them.
 */
import { type Live, clamp, node } from '../../../.vitepress/lib/shared/svg.ts'
import { cubicOut }               from '../../../.vitepress/lib/shared/timing.ts'
import * as schemas               from '../stage/schemas.ts'
import { uid }                    from '../stage/svg.ts'
import * as loop                  from './loop.ts'

/**
 * How a part comes in on its beat: fading, rising, growing, drawing along its
 * length, or sliding out from beneath the slide's first card.
 */
export type Arrival = keyof typeof ARRIVALS

/**
 * What a slide's frame is drawn with beside its slide, meaning the number at
 * its top right, where a slide carries one.
 */
interface Framing {
  folio? : number | null
}

/**
 * A slide as the talk plays it: its name, which a reader hears in place of the
 * drawing, the beats a speaker steps through, the classes its drawing carries,
 * and the drawing itself.
 */
export interface Slide {
  beats : readonly string[]
  cls   : string
  draw  : (sc: Scene) => void
  name  : string
}

/**
 * The class each way of coming in on a beat takes, written out whole so the
 * sheet builds each one.
 */
const ARRIVALS = {
  draw    : 'tk-bt-draw',
  fade    : 'tk-bt-fade',
  grow    : 'tk-bt-grow',
  rise    : 'tk-bt-rise',
  unstack : 'tk-bt-unstack'
} as const

/**
 * A slide drawn on the stage, stepping through its beats.
 */
export class Scene implements loop.Framed {
  /**
   * The beat the scene stands at, below zero before its first.
   */
  beat = -1
  /**
   * The time of the frame the scene last drew.
   */
  now  = performance.now()
  readonly slide : Slide
  readonly svg   : SVGSVGElement

  readonly #born    = this.now
  #defs             : SVGDefsElement | null = null
  readonly #hooks   : ((beat: number, instant: boolean) => void)[] = []
  readonly #started : (number | null)[]
  readonly #ticks   : ((sc: Scene) => void)[] = []
  readonly #timed   : SVGElement[]

  constructor(host: Element, slide: Slide, { folio = null }: Framing = {}) {
    this.slide = slide
    this.svg   = node('svg', {
      'aria-label' : slide.name,
      'class'      : `tr tk-slide ${slide.cls}`,
      'role'       : 'img',
      'viewBox'    : schemas.VIEW_BOX
    }, host)
    this.#started = slide.beats.map(() => null)
    slide.draw(this)
    if (folio) {
      const { head, right } = schemas.BOX
      this.text(right, head, String(folio).padStart(2, '0'), 'tk-label tk-end tk-halo')
    }
    this.#timed = [...this.svg.querySelectorAll<SVGElement>('[data-at],[data-until],[data-dim]')]
    for (const tick of this.#ticks) tick(this)
    loop.add(this)
  }

  /**
   * The slide's own definitions, made the first time a part needs them.
   */
  get defs(): SVGDefsElement {
    return this.#defs ??= node('defs', {}, this.svg)
  }

  /**
   * The slide's last beat.
   */
  get last(): number {
    return this.slide.beats.length - 1
  }

  /**
   * Holds `part` back until `beat`, then brings it in by `arrival`.
   */
  at<Part extends SVGElement>(beat: number, part: Part, arrival: Arrival = 'fade'): Part {
    part.classList.add('tk-bt', ARRIVALS[arrival])
    if (arrival === 'draw') part.setAttribute('pathLength', '1')
    part.dataset.at = String(beat)
    return part
  }

  /**
   * Seconds the scene has stood, held at zero for a viewer who has asked for
   * reduced motion.
   */
  clock(): number {
    return loop.paused() ? 0 : (this.now - this.#born) / 1000
  }

  /**
   * Dims `part` once `beat` begins.
   */
  dim<Part extends SVGElement>(beat: number, part: Part): Part {
    part.classList.add('tk-bt', 'tk-bt-dim')
    part.dataset.dim = String(beat)
    return part
  }

  dispose(): void {
    loop.drop(this)
    this.svg.remove()
  }

  el<Tag extends keyof SVGElementTagNameMap>(tag: Tag, attributes: Live = {}, parent: Element = this.svg) {
    return node(tag, attributes, parent)
  }

  frame(now: number): void {
    this.now = now
    for (const tick of this.#ticks) tick(this)
  }

  g(attributes: Live = {}, parent: Element = this.svg): SVGGElement {
    return node('g', attributes, parent)
  }

  /**
   * Steps to `beat`, every beat before it long begun and every beat after it
   * not yet, and `instant` skips the parts' own easing into place.
   */
  go(beat: number, instant = false): void {
    const to = Math.round(clamp(beat, 0, this.last))
    this.now = performance.now()
    this.#started.forEach((started, b) => {
      if (b > to) this.#started[b] = null
      else if (started === null) this.#started[b] = instant || b < to ? this.now - 1e6 : this.now
    })
    if (instant) {
      this.svg.classList.add('tk-instant')
      requestAnimationFrame(() => requestAnimationFrame(() => this.svg.classList.remove('tk-instant')))
    }
    for (const part of this.#timed) {
      const { at, dim, until } = part.dataset
      const shown              = dim === undefined
        ? (at === undefined || to >= +at) && (until === undefined || to < +until)
        : to >= +dim
      part.classList.toggle('on', shown)
    }
    for (const hook of this.#hooks) hook(to, instant)
    this.beat = to
    for (const tick of this.#ticks) tick(this)
  }

  /**
   * An id the page has not yet given, named for `name`.
   */
  id(name: string): string {
    return uid(name)
  }

  /**
   * Several lines of words set from one baseline, each line a span of its own,
   * `step` apart.
   */
  lines(
    x      : number,
    y      : number,
    rows   : readonly string[],
    cls    : string,
    step   : number,
    parent : Element = this.svg
  ): SVGTextElement {
    const text = node('text', { class: cls, x, y }, parent)
    rows.forEach((row, index) => node('tspan', { dy: index ? step : 0, text: row, x }, text))
    return text
  }

  /**
   * Runs `hook` whenever the scene steps to a beat.
   */
  on(hook: (beat: number, instant: boolean) => void): void {
    this.#hooks.push(hook)
  }

  /**
   * How far a beat's motion has come, `duration` seconds long after `delay`,
   * along `curve`.
   */
  p(beat: number, duration = 1, delay = 0, curve: (share: number) => number = cubicOut): number {
    const since = this.since(beat)
    if (since < 0) return 0
    return loop.paused() ? 1 : curve((since - delay) / duration)
  }

  /**
   * Seconds since `beat` began, below zero before it, and long since for a beat
   * passed over.
   */
  since(beat: number): number {
    const started = this.#started[beat] ?? null
    return started === null ? -1 : (this.now - started) / 1000
  }

  text(
    x          : number,
    y          : number,
    value      : string,
    cls = '',
    attributes : Live = {},
    parent     : Element = this.svg
  ): SVGTextElement {
    return node('text', { class: cls, x, y, ...attributes, text: value }, parent)
  }

  /**
   * Runs `tick` on every frame and every beat.
   */
  tick(tick: (sc: Scene) => void): void {
    this.#ticks.push(tick)
  }

  /**
   * Shows `part` until `beat` begins, fading it out then.
   */
  until<Part extends SVGElement>(beat: number, part: Part): Part {
    part.classList.add('tk-bt', 'tk-bt-fade')
    part.dataset.until = String(beat)
    return part
  }
}
