/**
 * The step-through: a talk on one stage that a viewer steps through beat by
 * beat with the arrow keys or a click, the opening cue bringing the first
 * slide in, the transition after each slide carrying it into the next with its
 * sound, the speaker in the corner entering the first time they speak, and the
 * closing cue after the last slide's last beat.
 */
import { landing } from '@tidemark/kit/controls'
import { useEventListener, useFullscreen } from '@vueuse/core'

import * as loop from '../beats/loop.ts'
import { Scene, type Slide } from '../beats/scene.ts'
import { Corner, ENTRANCE } from '../corner/corner.ts'
import { Microphone } from '../corner/microphone.ts'
import type { Speaker } from '../corner/portraits.ts'
import * as sound from '../sound/sound.ts'
import { ZOOM } from '../stage/schemas.ts'
import { type Take, run } from '../transition/transition.ts'
import { hold } from './hold.ts'

/**
 * A cue at one end of the talk: the sound it plays and what it does to the
 * slide it plays over, which hands back what stops it early.
 */
export interface Cue {
  play: (svg: SVGSVGElement, corner: Corner) => () => void
  voice: string
}

/**
 * Where a talk stands: the slide on the stage and its beat, the opening not
 * yet played before the first, and the closing played after the last.
 */
interface Stop {
  beat: number
  slide: number
}

/**
 * A talk as the step-through plays it: its slides in order, each with its
 * speaker, the transition after each slide but the last, its two cues, and
 * its sounds. Where it `holds`, a slide stepped forward into keeps its first
 * frame until the transition ends or the opening cue uncovers it, then plays
 * its first beat, and the talk opens on the first slide's first frame unless
 * the address names a later stop. Otherwise a slide arrives with that beat
 * complete.
 */
export interface Talk {
  closing: Cue
  gaps: readonly Take[]
  holds?: boolean
  opening: Cue & { lead: number; reveal?: number }
  slides: readonly { slide: Slide; speaker: Speaker }[]
  sounds: sound.Sounds
}

/**
 * The keys that step on and back, beside the arrow keys, Home, and End, which
 * the site's own choices answer.
 */
const KEYS: Readonly<Record<string, string>> = {
  ' ': 'ArrowRight',
  Backspace: 'ArrowLeft',
  Enter: 'ArrowRight',
  PageDown: 'ArrowRight',
  PageUp: 'ArrowLeft'
}

/**
 * Plays `talk` in `host`, which fills the window, until the page closes.
 */
export class Deck {
  readonly #closed: (() => void)[] = []
  #closedOver = false
  readonly #corner: Corner
  readonly #frame: HTMLElement
  #layer: HTMLElement
  readonly #mic = new Microphone()
  #pending = 0
  #running: (() => void) | null = null
  #scene: Scene
  readonly #spoken = new Set<Speaker>()
  readonly #stops: readonly Stop[]
  #stopped: (() => void) | null = null
  #at = 0
  #opened = false
  readonly #talk: Talk
  #waiting: (() => void) | null = null

  constructor(host: HTMLElement, talk: Talk) {
    this.#talk = talk
    this.#stops = talk.slides.flatMap(({ slide }, index) => slide.beats.map((_, beat) => ({ beat, slide: index })))
    sound.join(talk.sounds)
    host.classList.add('tk-deck')
    this.#frame = Object.assign(document.createElement('div'), { className: 'tk-frame tk-stage' })
    this.#frame.style.setProperty('--tk-zoom', String(ZOOM))
    host.append(this.#frame)
    this.#corner = new Corner(this.#frame)
    ;[this.#layer, this.#scene] = this.#place(0, this.#holds)
    this.#corner.set(talk.slides[0]!.speaker)
    this.#seek()
    const fullscreen = useFullscreen(host)
    const keyed = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'f') void fullscreen.toggle()
      else if (event.key === 'd') this.#scheme()
      else {
        const key = KEYS[event.key] ?? event.key
        const end = this.#stops.length
        const to = key === 'End' ? end - 1 : landing(key, this.#at, end + 1, false)
        if (to === undefined) return
        event.preventDefault()
        this.#step(to)
      }
    }
    this.#closed.push(
      useEventListener(document, 'keydown', keyed),
      useEventListener(host, 'click', () => this.#step(this.#at + 1)),
      useEventListener(window, 'hashchange', () => this.#seek()),
      useEventListener(window, 'pagehide', () => this.close())
    )
  }

  /**
   * Closes the talk: every listener taken off, the microphone and the page's
   * sound closed, and both layers of a transition under way taken down.
   */
  close(): void {
    this.#running?.()
    this.#running = null
    this.#stopped?.()
    this.#waiting?.()
    for (const undo of this.#closed.splice(0)) undo()
    this.#mic.stop()
    void sound.close()
    this.#scene.dispose()
    this.#corner.dispose()
    this.#frame.remove()
  }

  /**
   * Opens the page's sound and the viewer's microphone inside a press, since a
   * browser lets sound start only from a viewer's own press.
   */
  async #listen(): Promise<void> {
    const ctx = sound.ready()
    if (!ctx || this.#mic.heard) return
    await this.#mic.start(ctx)
    this.#corner.voice = this.#mic.heard ? this.#mic : null
  }

  /**
   * Plays the opening cue over the first slide, drawn again at its first beat,
   * the first speaker landing as the cue's last part settles.
   */
  #open(): void {
    this.#opened = true
    this.#jump(0)
    this.#spoken.clear()
    const held = this.#holds
    if (held) this.#replace(0, held)
    this.#stopped = this.#talk.opening.play(this.#scene.svg, this.#corner)
    if (held) this.#beginAfter(this.#talk.opening.reveal ?? 0)
    this.#arrive(0, loop.paused() ? 0 : this.#talk.opening.lead)
  }

  /**
   * Plays the first beat of the slide held on the stage in `ms` milliseconds,
   * unless a press or a jump moves the talk on first.
   */
  #beginAfter(ms: number): void {
    const scene = this.#scene
    const end = performance.now() + ms
    const waiter: loop.Framed = {
      frame: now => {
        if (now < end) return
        this.#waiting?.()
        scene.go(0)
      }
    }
    this.#waiting = () => {
      loop.drop(waiter)
      this.#waiting = null
    }
    loop.add(waiter)
  }

  /**
   * Whether a slide stepped forward into waits on its first frame, which a
   * viewer whose drawings hold never sees.
   */
  get #holds(): boolean {
    return !!this.#talk.holds && !loop.paused()
  }

  /**
   * Draws a slide on its own layer under the corner, `held` on its first frame
   * or else with its first beat complete.
   */
  #place(index: number, held = false): [HTMLElement, Scene] {
    const layer = Object.assign(document.createElement('div'), { className: 'tk-layer' })
    this.#frame.insertBefore(layer, this.#frame.querySelector('.tk-rings'))
    const folio = index > 0 && index < this.#talk.slides.length - 1 ? index + 1 : null
    const scene = new Scene(layer, this.#talk.slides[index]!.slide, { folio })
    if (held) hold(scene)
    else scene.go(0, true)
    return [layer, scene]
  }

  /**
   * Swaps the slide on the stage for a fresh drawing of slide `index`.
   */
  #replace(index: number, held = false): void {
    this.#scene.dispose()
    this.#layer.remove()
    ;[this.#layer, this.#scene] = this.#place(index, held)
  }

  /**
   * Sets the talk at the slide and beat the address names after its hash, as
   * `#3` for slide 3 or `#3.2` for its second beat, both counted from one.
   */
  #seek(): void {
    const [slide = Number.NaN, beat = 1] = location.hash.slice(1).split('.').map(Number)
    const to = this.#stops.findIndex(stop => stop.slide === slide - 1 && stop.beat === beat - 1)
    if (to < 0) return
    this.#opened = true
    this.#pending = 0
    this.#at = to
    this.#jump(to)
  }

  /**
   * Turns the dark scheme off or on, the corner's rings taking their colors
   * afresh from it.
   */
  #scheme(): void {
    document.documentElement.classList.toggle('dark')
    this.#corner.restyle()
  }

  /**
   * A new speaker lands in `land` seconds. A returning one appears at once.
   */
  #arrive(index: number, land: number): void {
    const { speaker } = this.#talk.slides[index]!
    if (this.#spoken.has(speaker)) {
      this.#corner.set(speaker)
      return
    }
    this.#spoken.add(speaker)
    const now = this.#corner.clock
    if (this.#corner.showing && this.#corner.person !== speaker) this.#corner.enter(speaker, now + land, now)
    else this.#corner.enter(speaker, now + land)
  }

  /**
   * Shows stop `to` at once with its speaker in the corner.
   */
  #jump(to: number): void {
    this.#stopped?.()
    this.#stopped = null
    this.#waiting?.()
    const { beat, slide } = this.#stops[to]!
    // An interrupted transition or the closing cue can leave even the same slide partly taken apart.
    if (this.#running || this.#closedOver || this.#scene.slide !== this.#talk.slides[slide]!.slide) {
      this.#running?.()
      this.#running = null
      this.#closedOver = false
      this.#replace(slide)
    }
    this.#scene.go(beat, true)
    this.#corner.settle()
    this.#spoken.add(this.#talk.slides[slide]!.speaker)
    this.#corner.set(this.#talk.slides[slide]!.speaker)
  }

  /**
   * Plays the next beat, slide transition or closing cue.
   */
  async #on(from: number, to: number): Promise<void> {
    this.#waiting?.()
    const stops = this.#stops
    if (to === stops.length) {
      this.#closedOver = true
      this.#stopped = this.#talk.closing.play(this.#scene.svg, this.#corner)
      return
    }
    const [was, now] = [stops[from]!, stops[to]!]
    if (was.slide === now.slide) {
      this.#scene.go(now.beat)
      return
    }
    this.#stopped?.()
    this.#stopped = null
    const held = this.#holds
    const [layer, scene] = this.#place(now.slide, held)
    const stop = new AbortController()
    this.#running = () => {
      stop.abort()
      scene.dispose()
      layer.remove()
    }
    await run(this.#frame, this.#layer, layer, this.#talk.gaps[was.slide]!, stop.signal)
    if (stop.signal.aborted) return
    this.#scene.dispose()
    this.#layer.remove()
    ;[this.#layer, this.#scene] = [layer, scene]
    layer.style.zIndex = ''
    if (held) scene.go(0)
    this.#arrive(now.slide, ENTRANCE.exit + 0.15 + ENTRANCE.lead)
    this.#running = null
    // The next transition takes over the queue as soon as it starts.
    while (!this.#running && this.#pending > 0) {
      this.#pending -= 1
      this.#advance()
    }
  }

  /**
   * Advances without asking for the microphone again on a queued press.
   */
  #advance(): void {
    const from = this.#at
    this.#at += 1
    void this.#on(from, this.#at)
  }

  /**
   * A forward press waits for a running transition. Other jumps land at once.
   */
  #step(to: number): void {
    void this.#listen()
    if (this.#running) {
      if (to > this.#at && this.#at + this.#pending < this.#stops.length) this.#pending += 1
      return
    }
    if (!this.#opened && to >= this.#at) {
      this.#open()
      return
    }
    if (to < 0 || to > this.#stops.length || to === this.#at) return
    if (to === this.#at + 1) this.#advance()
    else {
      this.#at = to
      this.#jump(to)
    }
  }
}
