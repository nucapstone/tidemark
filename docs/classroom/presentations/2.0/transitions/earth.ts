/**
 * Slide 4's globe as a transition onto it carries it: a copy of the opened
 * globe, and where Portland stands on it.
 */
import { Scene } from '../../beats/scene.ts'
import { copyOf } from '../../transition/look.ts'
import { OTHERS } from '../slides/others.ts'
import { globe } from '../slides/sphere.ts'
import { FAN, GLOBE, VIEWS } from '../slides/studies.ts'

/**
 * The seconds into slide 4 by which its globe has opened.
 */
const OPENED = 1.8

export const portland = globe(VIEWS[0]!, GLOBE.r)(...FAN[1]!)

/**
 * Copies slide 4's globe into `parent` as it stands once the slide has opened,
 * drawn on a scene of its own beside the slide in `incoming`. The copy leaves
 * out the gradient washes, and its lines keep their weight at every scale.
 */
export function openedGlobe(incoming: HTMLElement, parent: Element): void {
  const scene = new Scene(incoming, OTHERS, { elapsed: () => OPENED })
  scene.go(0, true)
  const art = scene.svg.querySelector('.tk-globe-sea')!.parentNode as SVGGElement
  for (const wash of art.querySelectorAll('[fill^="url"]')) wash.remove()
  const copy = copyOf(art, scene.svg, parent)
  scene.dispose()
  for (const line of copy.querySelectorAll('*')) {
    line.removeAttribute('clip-path')
    line.setAttribute('vector-effect', 'non-scaling-stroke')
  }
}
