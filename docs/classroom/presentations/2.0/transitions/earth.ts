/**
 * Slide 4's globe as a transition onto it carries it: a copy of the opened
 * globe, and where Portland stands on it.
 */
import { Scene } from '../../beats/scene.ts'
import { copyOf } from '../../transition/look.ts'
import { OTHERS } from '../slides/others.ts'
import { globe } from '../slides/sphere.ts'
import { FAN, GLOBE, TALK, VIEWS } from '../slides/studies.ts'

export const portland = globe(VIEWS[0]!, GLOBE.r)(...FAN[1]!)

/**
 * Copies the globe `art` drawn on `svg` into `parent`, leaving out the gradient
 * washes and ids, with each line keeping its weight at every scale.
 */
function carry(art: SVGGElement, parent: Element, svg: SVGSVGElement): void {
  const parts = [...art.querySelectorAll('*')]
  const copy = copyOf(art, svg, parent)
  const copies = [...copy.firstElementChild!.querySelectorAll('*')]
  parts.forEach((part, k) => {
    const line = copies[k]!
    if (part.getAttribute('fill')?.startsWith('url')) return line.remove()
    line.removeAttribute('clip-path')
    line.removeAttribute('id')
    line.setAttribute('vector-effect', 'non-scaling-stroke')
  })
}

/**
 * Copies slide 4's globe into `parent` as it stands once the slide has opened.
 * The slide in `incoming` draws that globe while it holds its carried look, and
 * a scene of its own draws it beside the slide otherwise.
 */
export function openedGlobe(incoming: HTMLElement, parent: Element): void {
  const held = incoming.querySelector<SVGGElement>('.tk-carried')
  if (held) return carry(held, parent, held.ownerSVGElement!)
  const scene = new Scene(incoming, OTHERS, { elapsed: () => TALK.held })
  scene.go(0, true)
  carry(scene.svg.querySelector('.tk-globe-sea')!.parentNode as SVGGElement, parent, scene.svg)
  scene.dispose()
}
