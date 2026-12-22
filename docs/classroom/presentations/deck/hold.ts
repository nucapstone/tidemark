/**
 * A slide's first frame, for a talk that holds each slide still through the
 * transition into it, and its first beat drawn from a recording's clock.
 */
import type { Scene } from '../beats/scene.ts'

/**
 * Draws a scene's first beat at any moment of it, so a seek, a pause, and
 * playing through all show one frame. The stylesheet eases each part in on the
 * page's own clock, so those transitions are paused and set by hand.
 */
export class FirstBeat {
  #drawn: 'held' | Animation[] | null = null
  readonly #scene: Scene

  constructor(scene: Scene) {
    this.#scene = scene
  }

  /**
   * Leaves the first beat, returning whether the parts still stand at the
   * first frame and so have to be set again.
   */
  end(): boolean {
    const drawn = this.#drawn
    this.#drawn = null
    if (Array.isArray(drawn)) drawn.forEach(easing => easing.cancel())
    return drawn === 'held'
  }

  /**
   * Draws the frame `ms` after the first beat begins, the first frame until
   * then, at the scene's own time `now`.
   */
  play(ms: number, now: number): void {
    const scene = this.#scene
    if (ms <= 0) {
      if (this.#drawn !== 'held') {
        this.end()
        hold(scene)
        this.#drawn = 'held'
      }
      scene.frame(now)
      return
    }
    if (Array.isArray(this.#drawn)) scene.frame(now)
    else {
      if (this.#drawn === null) hold(scene)
      scene.go(0, false, now)
      this.#drawn = easings(scene)
      this.#drawn.forEach(easing => easing.pause())
    }
    for (const easing of this.#drawn) easing.currentTime = ms
  }
}

/**
 * The transitions under way in `scene`, once its styles are brought up to
 * date.
 */
function easings(scene: Scene): Animation[] {
  return scene.svg.getAnimations({ subtree: true }).filter(animation => 'transitionProperty' in animation)
}

/**
 * Sets every part of `scene` at once where it stands before the first beat.
 */
export function hold(scene: Scene): void {
  scene.svg.classList.add('tk-instant')
  for (const part of scene.svg.querySelectorAll('[data-at],[data-until],[data-dim]')) {
    part.classList.toggle('on', !part.matches('[data-at],[data-dim]'))
  }
  // Reading the animations applies the new styles while `tk-instant` still stops their easing.
  easings(scene)
  scene.svg.classList.remove('tk-instant')
}
