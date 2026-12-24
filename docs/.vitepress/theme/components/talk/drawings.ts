/**
 * Loads each slide's drawing, with the change into it, as the recorded talk
 * comes near it, requesting the slide the talk stands on ahead of its neighbors,
 * and asks for each slide's voice rings alongside.
 */
import type { Recording } from '../../../../classroom/presentations/2.0/slides/timeline.ts'
import type { Slide } from '../../../../classroom/presentations/beats/scene.ts'
import type { Take } from '../../../../classroom/presentations/transition/transition.ts'

import { dressed } from '../../../../classroom/presentations/2.0/talk/dressed.ts'
import { OUTLINE } from '../../../../classroom/presentations/2.0/talk/outline.ts'
import { turn } from '../../../../classroom/presentations/2.0/transitions/frame.ts'
import { ringsOf } from './recorded-rings.ts'

/** A slide's drawing and timing and, after the first, the change into it. */
interface Drawn {
  readonly recording: Recording
  readonly slide: Slide
  readonly take?: Take
}

/** What draws a change on the veil. */
type Build = Parameters<typeof turn>[1]

/** What loads a slide and, after the first, what draws the change into it. */
type Loader = readonly [() => Promise<Slide>, (() => Promise<Build>)?]

const FIRST: Loader = [async () => (await import('../../../../classroom/presentations/2.0/slides/opening.ts')).OPENING]

/**
 * What loads each slide after the first, and what draws the change into it.
 */
export const LATER: readonly (readonly [() => Promise<Slide>, () => Promise<Build>])[] = [
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/readers.ts')).READERS,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/plucks.ts')).plucks
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/measurement.ts')).MEASUREMENT,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/pier.ts')).pier
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/others.ts')).OTHERS,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/planet.ts')).planet
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/feedback.ts')).FEEDBACK,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/book.ts')).page
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/data.ts')).DATA,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/book.ts')).coins
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/residual.ts')).RESIDUAL,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/trail.ts')).trail
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/yardstick.ts')).YARDSTICK,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/rain.ts')).rain
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/targets.ts')).TARGETS_SLIDE,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/rain.ts')).stream
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/casebook.ts')).CASEBOOK,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/tide.ts')).staff
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/tried.ts')).TRIED,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/tide.ts')).bar
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/next.ts')).NEXT,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/stack.ts')).stack
  ],
  [
    async () => (await import('../../../../classroom/presentations/2.0/slides/closing.ts')).CLOSING,
    async () => (await import('../../../../classroom/presentations/2.0/transitions/coast.ts')).coast
  ]
]

/** The drawings the page holds, by slide index, each loaded once. */
export class Drawings {
  private readonly drawn: (Drawn | undefined)[] = []
  private readonly loaders: readonly Loader[]
  private readonly loading = new Map<number, Promise<void>>()
  // Slides whose last request failed, asked for again only by `retry` or after `reconnect`.
  private readonly lost = new Set<number>()
  // Slides on their way that were asked for before the talk had passed them.
  private readonly coming = new Set<number>()
  private reconnections = 0

  // `later` loads each slide after the first.
  constructor(later = LATER) {
    this.loaders = [FIRST, ...later]
  }

  /**
   * Starts what the slide at `index` draws ahead of itself, where its drawing
   * is held, which takes too long to draw as the slide opens.
   */
  ahead(index: number): void {
    this.drawn[index]?.slide.ahead?.()
  }

  /** The drawing of the slide at `index`, which the page `holds`. */
  at(index: number): Drawn {
    const drawn = this.drawn[index]
    if (!drawn) throw new Error(`Slide ${index + 1} is not loaded`)
    return drawn
  }

  holds(index: number): boolean {
    return this.drawn[index] !== undefined
  }

  /**
   * Starts loading the slide at `index`, then the one before it, which the
   * change into it leaves, and the one after it. Returns what the stage waits
   * for, or nothing where it can draw at once. A slide before that has failed to
   * load is not waited for, and one still on its way once the talk has passed it
   * counts as failed.
   */
  near(index: number): Promise<unknown> | undefined {
    for (const each of [index, index - 1, index + 1]) if (!this.lost.has(each)) this.load(each)
    for (const each of this.coming) if (each < index) this.lost.add(each)
    for (const each of [index, index + 1]) if (this.loading.has(each)) this.coming.add(each)
    const waited = this.lost.has(index - 1) ? [index] : [index - 1, index]
    const pending = waited.flatMap(each => this.loading.get(each) ?? [])
    return pending.length > 0 ? Promise.all(pending) : undefined
  }

  /** Forgets every failure, since the network is back. */
  reconnect(): void {
    this.reconnections++
    this.lost.clear()
  }

  /** Asks again for each slide at or beside `index` that failed to load. */
  retry(index: number): void {
    for (const each of [index - 1, index, index + 1]) if (this.lost.has(each)) this.load(each)
  }

  private async fetch(index: number): Promise<void> {
    const [slide, build] = this.loaders[index]!
    const asked = this.reconnections
    // The drawing does not wait for the rings, and the portrait asks again for a failed read.
    void ringsOf(index).catch(() => false)
    const arrived = await Promise.all([slide(), build?.()]).catch(() => false as const)
    this.loading.delete(index)
    this.coming.delete(index)
    if (!arrived) {
      // A request the network's return overtook does not count, so `near` sends it again.
      if (asked === this.reconnections) this.lost.add(index)
      return
    }
    const [drawing, change] = arrived
    const { recording } = OUTLINE[index]!
    this.drawn[index] = { recording, slide: dressed(drawing), ...(change && { take: turn(index - 1, change) }) }
    this.lost.delete(index)
  }

  /** Requests the slide at `index` unless it is held, on its way, or off the deck. */
  private load(index: number): void {
    if (index < 0 || index >= OUTLINE.length || this.holds(index) || this.loading.has(index)) return
    this.loading.set(index, this.fetch(index))
  }
}

export const drawings = new Drawings()
