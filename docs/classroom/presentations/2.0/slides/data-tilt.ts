/**
 * The tip slide 6's map takes while the passes land on it, and the drawing of
 * its own it moves to for that.
 */
import type { Scene } from '../../beats/scene.ts'
import { fx } from './motion.ts'

/**
 * How far the map tips back in degrees under the passes, its perspective in
 * stage units, and the seconds it takes to level, starting `early` seconds
 * before the last pass has landed.
 */
export const TILT = { angle: 50, distance: 1400, early: 0.3, level: 1.6 } as const

/**
 * Tips the map back about (`x`, `y`) by `angle` degrees. An SVG group takes no
 * 3D transform, so the tipped map moves to a drawing of its own behind the
 * slide's, and moves back once level.
 */
export function tilter(sc: Scene, group: SVGGElement, x: number, y: number): (angle: number) => void {
  const host = sc.svg.parentElement!
  const sheet = document.createElement('div')
  const view = sc.svg.cloneNode(false) as SVGSVGElement
  view.removeAttribute('aria-label')
  view.removeAttribute('role')
  view.setAttribute('aria-hidden', 'true')
  Object.assign(view.style, { height: '100%', width: '100%' })
  Object.assign(sheet.style, {
    inset: '0',
    pointerEvents: 'none',
    position: 'absolute',
    transformOrigin: `${fx(x / 16)}% ${fx(y / 9)}%`,
    zIndex: '-1'
  })
  sheet.append(view)
  sc.svg.after(sheet)
  host.setAttribute('style', `${host.getAttribute('style') ?? ''};isolation:isolate`)
  const slot = sc.g()
  group.before(slot)
  return angle => {
    const tipped = angle > 0.01
    if (tipped !== (group.parentNode === view)) {
      if (tipped) view.append(group)
      else slot.after(group)
    }
    sheet.style.transform = tipped
      ? `perspective(${fx((TILT.distance * sheet.clientWidth) / 1600)}px) rotateX(${angle.toFixed(3)}deg)`
      : ''
  }
}
