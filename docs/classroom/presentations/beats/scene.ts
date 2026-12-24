/**
 * A slide on the stage in beats: its drawing, the parts that wait for a beat,
 * and the frames that move it between them.
 */
import { type Live, clamp, cubicOut, node } from '@tidemark/kit/drawing'

import * as schemas from '../stage/schemas.ts'
import { uid } from '../stage/svg.ts'
import { type Arrival, ARRIVALS } from './arrivals.ts'
import * as loop from './loop.ts'

/**
 * A slide may carry a page number and follow a recording. Its playhead
 * gives both the time on the recording and the seconds into a given beat
 * on the slide, which may have been cut shorter in the edit.
 */
interface Framing {
  elapsed?: (seconds: number, beat: number) => number
  folio?: number | null
  inParts?: boolean
}

/**
 * A slide as the talk plays it: its name, which a reader hears in place of the
 * drawing, the beats a speaker steps through, the classes its drawing carries,
 * and the drawing itself, which may pause between its parts. A player calls
 * `ahead` before the slide first shows, for what takes too long to draw as it
 * opens.
 */
export interface Slide {
  beats: readonly string[]
  cls: string
  draw: (sc: Scene) => Iterable<void> | void
  name: string
  ahead?: () => unknown
  head?: schemas.Head
}

/**
 * A tick a scene runs, and whether it read nothing still moving when it last
 * ran.
 */
interface Tick {
  settled: boolean
  step: (sc: Scene) => void
}

/**
 * A slide drawn on the stage, stepping through its beats.
 */
export class Scene implements loop.Framed {
  /**
   * The beat the scene stands at, below zero before its first.
   */
  beat = -1
  /**
   * Whether a transition has set its carried parts down on the slide, which
   * then stand whole whatever the slide's clock reads.
   */
  landed = false
  /**
   * The time of the frame the scene last drew.
   */
  now = performance.now()
  /**
   * The drawing still to be done, each `next` of it one part of the slide.
   */
  readonly parts: Generator<void, void>
  readonly slide: Slide
  readonly svg: SVGSVGElement

  readonly #born = this.now
  #defs: SVGDefsElement | null = null
  readonly #elapsed: Framing['elapsed']
  readonly #hooks: ((beat: number, instant: boolean) => void)[] = []
  #moving = false
  readonly #started: (number | null)[]
  readonly #ticks: Tick[] = []
  #timed: SVGElement[] = []

  constructor(host: Element, slide: Slide, { elapsed, folio = null, inParts = false }: Framing = {}) {
    this.#elapsed = elapsed
    this.slide = slide
    this.svg = node(
      'svg',
      {
        'aria-label': slide.name,
        class: `tr tk-slide ${slide.cls}`,
        role: 'img',
        viewBox: schemas.VIEW_BOX
      },
      host
    )
    this.#started = slide.beats.map(() => null)
    this.parts = this.#drawing(folio)
    if (inParts) this.parts.next()
    else Array.from(this.parts)
  }

  /**
   * Draws the slide, page number, and first frame, pausing where `draw` does.
   */
  *#drawing(folio: number | null): Generator<void, void> {
    const parts = this.slide.draw(this)
    if (parts) yield* parts
    if (folio) {
      const { kicker } = this.slide.head ?? schemas.HEAD
      this.text(schemas.BOX.right, kicker, String(folio).padStart(2, '0'), 'tk-label tk-end tk-halo')
    }
    this.#timed = [...this.svg.querySelectorAll<SVGElement>('[data-at],[data-until],[data-dim]')]
    this.frame(this.now)
    if (!this.#elapsed) loop.add(this)
  }

  /**
   * The slide's own definitions, made the first time a part needs them.
   */
  get defs(): SVGDefsElement {
    return (this.#defs ??= node('defs', {}, this.svg))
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
   * Seconds the scene has stood, held at zero while the site's drawings hold,
   * which keeps the tick reading it running on every frame.
   */
  clock(): number {
    this.#moving = true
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

  /**
   * Draws the frame at `now`, running each tick by its place in the list, so
   * a frame makes no iterator, and passing over each tick that read nothing
   * still moving when it last ran, so a scene at rest draws nothing.
   */
  frame(now: number): void {
    this.now = now
    for (let index = 0; index < this.#ticks.length; index++) {
      const tick = this.#ticks[index]!
      if (tick.settled && !this.#elapsed) continue
      this.#moving = false
      tick.step(this)
      tick.settled = !this.#moving
    }
  }

  g(attributes: Live = {}, parent: Element = this.svg): SVGGElement {
    return node('g', attributes, parent)
  }

  /**
   * Steps to `beat`, every beat before it long begun and every beat after it
   * not yet, and `instant` skips the parts' own easing into place. A recorded
   * scene gets `now` and its later frames from the player, in milliseconds.
   */
  go(beat: number, instant = false, now = performance.now()): void {
    const to = Math.round(clamp(beat, 0, this.last))
    this.now = now
    const whole = instant || to < this.beat
    this.#started.forEach((started, b) => {
      if (b > to) this.#started[b] = null
      else if (started === null || whole) this.#started[b] = whole || b < to ? this.now - 1e6 : this.now
    })
    if (instant) {
      this.svg.classList.add('tk-instant')
      requestAnimationFrame(() => requestAnimationFrame(() => this.svg.classList.remove('tk-instant')))
    }
    for (const part of this.#timed) {
      const { at, dim, until } = part.dataset
      const shown =
        dim === undefined ? (at === undefined || to >= +at) && (until === undefined || to < +until) : to >= +dim
      part.classList.toggle('on', shown)
    }
    for (const hook of this.#hooks) hook(to, instant)
    this.beat = to
    for (const tick of this.#ticks) tick.settled = false
    this.frame(this.now)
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
    x: number,
    y: number,
    rows: readonly string[],
    cls: string,
    step: number,
    parent: Element = this.svg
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
   * along `curve`, none before the beat begins and all of it for a beat passed
   * over, which keeps the tick reading it running until the motion ends.
   */
  p(beat: number, duration = 1, delay = 0, curve: (share: number) => number = cubicOut): number {
    const started = this.#started[beat] ?? null
    if (started === null) return 0
    if (loop.paused()) return 1
    const elapsed = this.#elapsed?.(this.now / 1000, beat) ?? (this.now - started) / 1000
    const share = (elapsed - delay) / duration
    if (share < 1) this.#moving = true
    return curve(share)
  }

  /**
   * Seconds on the page's one clock at the frame's time, held at zero while
   * the site's drawings hold, which keeps the tick reading it running on every
   * frame.
   */
  seconds(): number {
    this.#moving = true
    if (this.#elapsed) return loop.paused() ? 0 : this.now / 1000
    return loop.seconds(this.now)
  }

  text(
    x: number,
    y: number,
    value: string,
    cls = '',
    attributes: Live = {},
    parent: Element = this.svg
  ): SVGTextElement {
    return node('text', { class: cls, x, y, ...attributes, text: value }, parent)
  }

  /**
   * Runs `tick` on every beat, and on every frame while what it reads still
   * moves: a beat's motion through `p` until it ends, or a clock through
   * `clock` or `seconds` for as long as the scene stands.
   */
  tick(tick: (sc: Scene) => void): void {
    this.#ticks.push({ settled: false, step: tick })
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
