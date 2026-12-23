/**
 * Loads each slide's drawing, with the change into it, as the recorded talk
 * comes near it, and asks for its voice rings alongside. The first slide's
 * drawing loads with the player.
 */
import type { Recording } from '../../../../classroom/presentations/2.0/slides/timeline.ts'
import type { Slide } from '../../../../classroom/presentations/beats/scene.ts'
import type { Take } from '../../../../classroom/presentations/transition/transition.ts'

import { OPENING } from '../../../../classroom/presentations/2.0/slides/opening.ts'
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

/**
 * What loads each slide after the first, and what draws the change into it.
 */
const LATER: readonly (readonly [() => Promise<Slide>, () => Promise<Build>])[] = [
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
class Drawings {
  private readonly drawn: (Drawn | undefined)[] = [{ recording: OUTLINE[0]!.recording, slide: dressed(OPENING) }]
  private readonly loading = new Map<number, Promise<void>>()

  /**
   * Starts what the slide at `index` draws ahead of itself, where its drawing
   * is held, which takes too long to draw as the slide opens.
   */
  ahead(index: number): void {
    this.drawn[index]?.slide.ahead?.()
  }

  /** The drawing of the slide at `index`, which `near` has loaded. */
  at(index: number): Drawn {
    const drawn = this.drawn[index]
    if (!drawn) throw new Error(`Slide ${index + 1} is not loaded`)
    return drawn
  }

  /**
   * Loads what the slide at `index` draws from, its own drawing and the one the
   * change into it leaves, and starts loading the slide after it. Returns
   * nothing where both are already held, so the stage draws at once.
   */
  near(index: number): Promise<unknown> | undefined {
    // A slide ahead that fails to load is asked for again once the talk reaches it.
    if (index + 1 < OUTLINE.length) void this.load(index + 1).catch(() => false)
    const missing = [index - 1, index].filter(each => each >= 0 && !this.drawn[each])
    return missing.length > 0 ? Promise.all(missing.map(each => this.load(each))) : undefined
  }

  private load(index: number): Promise<void> {
    if (this.drawn[index]) return Promise.resolve()
    let pending = this.loading.get(index)
    if (!pending) {
      pending = this.fetch(index)
      this.loading.set(index, pending)
    }
    return pending
  }

  private async fetch(index: number): Promise<void> {
    const [slide, build] = LATER[index - 1]!
    // The drawing does not wait for the rings, and the portrait asks again for a failed read.
    void ringsOf(index).catch(() => false)
    try {
      const [drawing, change] = await Promise.all([slide(), build()])
      const { recording } = OUTLINE[index]!
      this.drawn[index] = { recording, slide: dressed(drawing), take: turn(index - 1, change) }
    } finally {
      this.loading.delete(index)
    }
  }
}

export const drawings = new Drawings()
