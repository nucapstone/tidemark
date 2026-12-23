/**
 * The frame a step-through stands its talk in, each slide drawn on a layer of
 * its own.
 */
import { Scene, type Slide } from '../beats/scene.ts'
import { ZOOM } from '../stage/schemas.ts'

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
 * Draws `slide` on its own layer of `frame` under the corner's rings, with its
 * first beat complete.
 */
export function placed(folio: number | null, frame: HTMLElement, slide: Slide): [HTMLElement, Scene] {
  const layer = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  frame.insertBefore(layer, frame.querySelector('.tk-rings'))
  const scene = new Scene(layer, slide, { folio })
  scene.go(0, true)
  return [layer, scene]
}
