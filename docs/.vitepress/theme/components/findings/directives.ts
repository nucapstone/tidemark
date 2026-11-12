import { DURATIONS, PAUSES }                          from '@tidemark/kit/drawing'
import { type Directive, type VNode, withDirectives } from 'vue'

/**
 * Fades the element it sits on in as it mounts, at once where its value is
 * true and after the link pause otherwise, over the hover time, and sets it
 * standing under reduced motion.
 */
export const vFaded: Directive<Element, boolean> = {
  mounted(element, { value: picked }) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    element.animate([{ opacity: 0 }, { opacity: getComputedStyle(element).opacity }], {
      delay    : picked ? 0 : PAUSES.link,
      duration : DURATIONS.hover,
      easing   : 'ease-out',
      fill     : 'backwards'
    })
  }
}

/**
 * Sets `element` as wide as its words rounded up to the pixel, once the
 * faces have loaded as well where they have not yet, so its hairline lands
 * on a whole pixel. It reads the laid-out width, which the card's scale
 * while it stands shut or grows open leaves untouched, and measures again
 * only once its words change.
 */
function fitted(element: HTMLElement): void {
  const said = (): string => `${element.textContent ?? ''}|${document.fonts.status}`
  if (element.dataset.whole === said()) return
  const size = (): void => {
    element.dataset.whole = said()
    element.style.width   = ''
    element.style.width   = `${Math.ceil(Number(getComputedStyle(element).width.replace('px', '')))}px`
  }
  size()
  if (document.fonts.status !== 'loaded') void document.fonts.ready.then(size)
}

/**
 * Sizes the element it sits on to its words at a whole pixel as it mounts
 * and each time it updates.
 */
export const vWhole: Directive<HTMLElement> = { mounted: fitted, updated: fitted }

/**
 * Sizes a box to its words rounded up to the pixel as it arrives and each
 * time it changes, so its hairline lands on a whole pixel.
 */
export const whole = (node: VNode): VNode => withDirectives(node, [[vWhole]])
