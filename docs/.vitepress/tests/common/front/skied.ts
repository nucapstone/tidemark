import { type VueWrapper, mount } from '@vue/test-utils'
import { vi } from 'vitest'
import { markRaw } from 'vue'

import { Layout }   from '../../../lib/shared/front/cycle/layout.ts'
import { Network }  from '../../../lib/shared/front/cycle/network.ts'
import { SETTLING } from '../../../lib/shared/front/cycle/schemas.ts'
import { Crossing } from '../../../lib/shared/front/cycle/sky.ts'
import { Playing }  from '../../../theme/components/front/cycle/playing.ts'
import { CardSky }  from '../../../theme/components/front/cycle/sky.tsx'
import { resizing } from '../harness/mounting.ts'

export const NETWORK = markRaw(new Network())

const LAYOUT = markRaw(new Layout(NETWORK.plate, { scale: 1, size: [640, 500] }))

export const CARD     = { bottom: 395, height: 395, left: 0, right: 430, top: 0, width: 430, x: 0, y: 0 }
export const FLIGHT   = NETWORK.flights[2]!
export const CROSSING = new Crossing(FLIGHT, { layout: LAYOUT, network: NETWORK, spec: SETTLING }, [CARD.width, CARD.height])
export const MIDDLE   = (CROSSING.opens + CROSSING.closes) / 2

/**
 * A browser animation as far as the sky uses it, recording where it is sought.
 */
function animation() {
  return {
    cancel      : vi.fn<() => void>(),
    currentTime : 0 as number,
    effect      : { setKeyframes: vi.fn<(frames: unknown) => void>(), updateTiming: vi.fn<(timing: unknown) => void>() },
    pause       : vi.fn<() => void>()
  }
}

/**
 * Every animation the sky has stood since `animating` last ran, beside its element.
 */
export const made: { animation: ReturnType<typeof animation>, element: Element }[] = []

/**
 * Replaces the browser's animations with recorded ones, over a card of `CARD`'s size.
 */
export function animating(): void {
  made.length = 0
  vi.spyOn(Element.prototype, 'animate').mockImplementation(function animate(this: Element) {
    const one = animation()
    made.push({ animation: one, element: this })
    return one as unknown as Animation
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(CARD as DOMRect)
}

/**
 * Mounts the sky on the page, fitted to a card, beside the playing it follows and
 * words of the classes `words` standing over the card.
 */
export async function sky(words: string[] = []): Promise<{ playing: Playing, widget: VueWrapper }> {
  const lay     = resizing()
  const playing = markRaw(new Playing(NETWORK))
  const widget  = mount(CardSky, { attachTo: document.body, props: { layout: LAYOUT, network: NETWORK, playing } })
  for (const word of words) widget.element.parentElement!.insertAdjacentHTML('beforeend', `<p data-worded class='${word}'></p>`)
  await lay(CARD.width)
  return { playing, widget }
}

/**
 * Reads the animation standing on the element of `FLIGHT`'s rig that `selector` names.
 */
export const animationOf = (widget: VueWrapper, selector: string): ReturnType<typeof animation> => {
  const rig  = widget.get(`[data-pass="${FLIGHT.number}"]`).element
  const part = rig.matches(selector) ? rig : rig.querySelector(selector)
  return made.find(({ element }) => element === part)!.animation
}

/**
 * Reads where each animation of `FLIGHT`'s rig stands.
 */
export const sought = (widget: VueWrapper): number[] => {
  const rig = widget.get(`[data-pass="${FLIGHT.number}"]`).element
  return made.filter(({ element }) => element === rig || element.parentElement === rig).map(({ animation: one }) => one.currentTime)
}
