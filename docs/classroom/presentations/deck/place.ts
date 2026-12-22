/**
 * The frame a step-through stands its talk in, each slide drawn on a layer of
 * its own, and the wait before a held slide plays its first beat.
 */
import * as loop from '../beats/loop.ts'
import { Scene, type Slide } from '../beats/scene.ts'
import { ZOOM } from '../stage/schemas.ts'
import { hold } from './hold.ts'

/**
 * Plays the first beat of `scene` in `ms` milliseconds, handing back what
 * calls the wait off.
 */
export function beginAfter(ms: number, scene: Scene): () => void {
  const end = performance.now() + ms
  const waiter: loop.Framed = {
    frame: now => {
      if (now < end) return
      loop.drop(waiter)
      scene.go(0)
    }
  }
  loop.add(waiter)
  return () => loop.drop(waiter)
}

/**
 * The frame a talk's slides stand in, inside `host`.
 */
export function frameIn(host: HTMLElement): HTMLElement {
  const frame = Object.assign(document.createElement('div'), { className: 'tk-frame tk-stage' })
  frame.style.setProperty('--tk-zoom', String(ZOOM))
  host.append(frame)
  return frame
}

/**
 * Draws `slide` on its own layer of `frame` under the corner's rings, `held`
 * on its first frame or else with its first beat complete.
 */
export function placed(
  folio: number | null,
  frame: HTMLElement,
  held: boolean,
  slide: Slide
): [HTMLElement, Scene] {
  const layer = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  frame.insertBefore(layer, frame.querySelector('.tk-rings'))
  const scene = new Scene(layer, slide, { folio })
  if (held) hold(scene)
  else scene.go(0, true)
  return [layer, scene]
}
