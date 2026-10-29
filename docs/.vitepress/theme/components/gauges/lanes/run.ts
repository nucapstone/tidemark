import { useMotion }                        from '@tidemark/kit/motion'
import { computed, ref, shallowRef, watch } from 'vue'

import { ticking }           from '../../../../lib/shared/drawing/frames.ts'
import { Course }            from '../../../../lib/shared/gauges/lanes/course.ts'
import { Ramp }              from '../../../../lib/shared/gauges/lanes/ramp.ts'
import { LANES, type Lanes } from '../../../../lib/shared/gauges/lanes/schemas.ts'

/**
 * The dot's run down the route, which plays from any place along the course to
 * its end at the lanes' pace, eases to a step a reader presses or keys to, and
 * follows a drag at once, each move on the site's own clock through `ticking`.
 * While the site's drawings hold, as they do for a reader who prefers reduced
 * motion until they press play, each move lands whole where it was sent, and a
 * move under way when they hold waits where it stands and plays on from there
 * once they play again.
 *
 * Args:
 *   run: The pace the dot keeps and how long it takes to reach it.
 */
export class Run {
  readonly course    = shallowRef(new Course([]))
  readonly playing   = ref(false)
  readonly travelled = ref(0)
  /**
   * The box the dot has reached last, counted from the route's first.
   */
  readonly reached   = computed(() => this.course.value.reached(this.travelled.value))
  /**
   * The strip's step the dot stands at.
   */
  readonly step      = computed(() => this.course.value.stepAt(this.travelled.value))

  readonly #clock  = ticking(seconds => { this.#advance(seconds) })
  #elapsed         = 0
  #move            : Ramp | undefined
  readonly #paused = useMotion().paused
  readonly #run    : Lanes['run']

  constructor(run: Lanes['run'] = LANES.run) {
    this.#run = run
    watch(this.#paused, held => {
      if (held) this.#clock.stop()
      else if (this.#move) this.#clock.start()
    })
  }

  /**
   * Whether the dot has run the whole route.
   */
  get landed(): boolean {
    return this.travelled.value >= this.course.value.total
  }

  /**
   * Plays a newly measured course from `from` down it.
   */
  lay(course: Course, from = 0): void {
    this.course.value = course
    this.play(from)
  }

  /**
   * Plays the course from `from` down it to its end.
   */
  play(from = 0): void {
    this.#go(from, this.course.value.total, true)
  }

  /**
   * Measures the same route again, as the lanes give way to the route listed
   * alone or back, keeping the dot at the strip's step it stood at and playing
   * on where it was playing.
   */
  relay(course: Course): void {
    const step        = this.step.value
    this.course.value = course
    if (this.playing.value) this.play(course.lengthAt(step))
    else this.travelled.value = course.lengthAt(step)
  }

  /**
   * Lays a course with its whole route drawn and the dot at rest.
   */
  rest(course: Course): void {
    this.#halt()
    this.course.value    = course
    this.travelled.value = course.total
  }

  /**
   * Moves the dot to the strip's `step`, easing there where the reader pressed
   * or keyed to it and following at once where they drag.
   */
  seek(step: number, sweep: boolean): void {
    const to = this.course.value.lengthAt(step)
    if (sweep) this.#go(this.travelled.value, to, false)
    else {
      this.#halt()
      this.travelled.value = to
    }
  }

  /**
   * Pauses the dot where it runs, or plays it on from where it stands, from
   * the route's head once it has landed.
   */
  readonly toggle = (): void => {
    if (this.playing.value) this.#halt()
    else this.play(this.landed ? 0 : this.travelled.value)
  }

  /**
   * Carries the move on by the `seconds` since the clock's last frame, and
   * stops the clock once the dot lands.
   */
  #advance(seconds: number): void {
    this.#elapsed        += seconds
    this.travelled.value  = this.#move!.at(this.#elapsed)
    if (this.#elapsed >= this.#move!.time) this.#halt()
  }

  #go(from: number, to: number, playing: boolean): void {
    this.#halt()
    if (this.#paused.value) {
      this.travelled.value = to
      return
    }
    this.travelled.value = from
    this.#elapsed        = 0
    this.#move           = new Ramp(from, to, this.#run)
    this.playing.value   = playing
    this.#clock.start()
  }

  #halt(): void {
    this.#clock.stop()
    this.#move         = undefined
    this.playing.value = false
  }
}
