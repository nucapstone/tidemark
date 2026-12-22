/**
 * A slide's first frame, for a talk that holds each slide still through the
 * transition into it, and a beat drawn from a recording's clock.
 */
import type { Scene } from '../beats/scene.ts'

/**
 * Draws one of a scene's beats at any moment of it, so a seek, a pause, and
 * playing through all show one frame. The stylesheet eases each part in on the
 * page's own clock, so those transitions are paused and set by hand.
 */
export class ClockedBeat {
  #beat = 0
  #drawn: 'held' | Animation[] | null = null
  readonly #scene: Scene

  constructor(scene: Scene) {
    this.#scene = scene
  }

  /**
   * Leaves the beat, returning whether the parts still stand at the frame
   * before it and so have to be set again.
   */
  end(): boolean {
    const drawn = this.#drawn
    this.#drawn = null
    if (Array.isArray(drawn)) drawn.forEach(easing => easing.cancel())
    return drawn === 'held'
  }

  /**
   * Draws the frame `ms` after `beat` begins, the frame before it until then,
   * at the scene's own time `now`.
   */
  play(beat: number, ms: number, now: number): void {
    const scene = this.#scene
    if (beat !== this.#beat) {
      this.end()
      this.#beat = beat
    }
    if (ms <= 0) {
      if (this.#drawn !== 'held') {
        this.end()
        hold(scene, beat)
        this.#drawn = 'held'
      }
      scene.frame(now)
      return
    }
    if (Array.isArray(this.#drawn)) scene.frame(now)
    else {
      if (this.#drawn === null) hold(scene, beat)
      scene.go(beat, false, now)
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
 * Sets every part of `scene` at once where it stands before `beat` begins.
 */
export function hold(scene: Scene, beat = 0): void {
  if (beat > 0) scene.go(beat - 1, true, scene.now)
  else {
    scene.svg.classList.add('tk-instant')
    for (const part of scene.svg.querySelectorAll('[data-at],[data-until],[data-dim]')) {
      part.classList.toggle('on', !part.matches('[data-at],[data-dim]'))
    }
  }
  // Reading the animations applies the new styles while `tk-instant` still stops their easing.
  easings(scene)
  scene.svg.classList.remove('tk-instant')
}
