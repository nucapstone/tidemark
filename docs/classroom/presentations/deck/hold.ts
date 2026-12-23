/**
 * A beat drawn from a recording's clock, and the frame before it.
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
      release(scene)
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
 * Sets every part of `scene` at once where it stands before `beat` begins,
 * `tk-instant` stopping their easing until a frame has painted or the scene is
 * released.
 */
function hold(scene: Scene, beat: number): void {
  if (beat > 0) scene.go(beat - 1, true, scene.now)
  else {
    scene.svg.classList.add('tk-instant')
    requestAnimationFrame(() => requestAnimationFrame(() => scene.svg.classList.remove('tk-instant')))
    for (const part of scene.svg.querySelectorAll('[data-at],[data-until],[data-dim]')) {
      part.classList.toggle('on', !part.matches('[data-at],[data-dim]'))
    }
  }
}

/**
 * Lets `scene` ease again, applying the styles it was held at first where the
 * page may not have done so yet.
 */
function release(scene: Scene): void {
  if (!scene.svg.classList.contains('tk-instant')) return
  // Reading the animations applies the new styles while `tk-instant` still stops their easing.
  easings(scene)
  scene.svg.classList.remove('tk-instant')
}
