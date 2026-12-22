/**
 * A transition between two slides on the stage: the veil it draws on, and the
 * run that plays it with its sound.
 */
import { clamp, node } from '@tidemark/kit/drawing'

import * as loop from '../beats/loop.ts'
import * as sound from '../sound/sound.ts'
import { VIEW_BOX } from '../stage/schemas.ts'

/**
 * The drawing of one moment of a transition, a share `t` of the way through,
 * with the slide coming in and the slide going out.
 */
export type Moment = (t: number, incoming: HTMLElement, outgoing: HTMLElement) => void

/**
 * A transition: its name, how long it runs in milliseconds, the voice it
 * plays and the share of its run that voice starts at, and what draws it on
 * the veil, which hands back the drawing for each moment.
 */
export interface Take {
  cue: string
  cueAt: number
  draw: (veil: SVGSVGElement) => Moment
  duration: number
  name: string
}

/**
 * Takes a transition down, however far it ran. The take draws its last moment,
 * which clears its own look from both layers and shows again every part it hid,
 * and the clip and stacking order the change set come off, leaving each style a
 * slide set on its layer.
 */
export function settle(draw: Moment, incoming: HTMLElement, outgoing: HTMLElement): void {
  draw(1, incoming, outgoing)
  incoming.style.clipPath = ''
  incoming.style.zIndex = ''
  outgoing.style.zIndex = ''
}

/**
 * Plays `take` between the `outgoing` and `incoming` layers on `frame`, with
 * its sound, on the page's one frame loop, resolving once the incoming slide
 * stands alone or the deck interrupts the transition to seek or close.
 */
export function run(
  frame: HTMLElement,
  outgoing: HTMLElement,
  incoming: HTMLElement,
  take: Take,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise(resolve => {
    const veil = veilIn(frame)
    incoming.style.zIndex = '2'
    outgoing.style.zIndex = '1'
    incoming.style.clipPath = 'inset(0 0 100% 0)'
    const draw = take.draw(veil)
    const start = performance.now()
    const duration = loop.paused() ? 1 : take.duration
    let cued = false
    const finish = (): void => {
      signal?.removeEventListener('abort', finish)
      loop.drop(running)
      settle(draw, incoming, outgoing)
      veil.remove()
      resolve()
    }
    const running: loop.Framed = {
      frame(now) {
        const t = clamp((now - start) / duration)
        draw(t, incoming, outgoing)
        if (!cued && t >= take.cueAt) {
          cued = true
          sound.play(take.cue, signal)
        }
        if (t >= 1) finish()
      }
    }
    signal?.addEventListener('abort', finish)
    loop.add(running)
  })
}

/**
 * The veil over the whole stage inside `frame`, which a transition or a cue
 * draws on.
 */
export const veilIn = (frame: Element): SVGSVGElement =>
  node('svg', { class: 'tk-veil', preserveAspectRatio: 'none', viewBox: VIEW_BOX }, frame)
