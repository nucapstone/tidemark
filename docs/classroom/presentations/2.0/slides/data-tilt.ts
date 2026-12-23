/**
 * The tip slide 6's map takes while the passes land on it, and the drawing of
 * its own it moves to for that.
 */
import type { Box, Point } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { fx } from './motion.ts'

/**
 * How far the map tips back in degrees under the passes, its perspective in
 * stage units, and the seconds it takes to level, starting `hold` seconds after
 * the passes' landing span closes.
 */
export const TILT = { angle: 50, distance: 1400, hold: 0.73, level: 1.6 } as const

/**
 * A length across the stage as a share of its width.
 */
const across = (units: number): string => `${fx(units / 16)}%`

/**
 * A length down the stage as a share of its height.
 */
const down = (units: number): string => `${fx(units / 9)}%`

/**
 * A drawing of the map's own behind the slide's, tipping about `at`, in a frame
 * that fades in from the panel's left and top as far as `fade` names.
 */
function behind(sc: Scene, at: Point, fade: { left: number; top: number }, [x, y]: Box) {
  const frame = document.createElement('div')
  const sheet = document.createElement('div')
  const view = sc.svg.cloneNode(false) as SVGSVGElement
  view.removeAttribute('aria-label')
  view.removeAttribute('role')
  view.setAttribute('aria-hidden', 'true')
  Object.assign(view.style, { height: '100%', overflow: 'visible', width: '100%' })
  Object.assign(sheet.style, {
    inset: '0',
    position: 'absolute',
    transformOrigin: `${across(at[0])} ${down(at[1])}`
  })
  Object.assign(frame.style, {
    inset: '0',
    maskComposite: 'intersect',
    maskImage:
      `linear-gradient(to right, transparent ${across(x)}, #000 ${across(x + fade.left)}), ` +
      `linear-gradient(transparent ${down(y)}, #000 ${down(y + fade.top)})`,
    pointerEvents: 'none',
    position: 'absolute',
    zIndex: '-1'
  })
  sheet.append(view)
  frame.append(sheet)
  sc.svg.after(frame)
  return { frame, sheet, view }
}

/**
 * Tips the map back about `at` by `angle` degrees. An SVG group takes no 3D
 * transform, so the tipped map moves to a drawing of its own behind the
 * slide's, and moves back once level. The panel the map shows stays flat: the
 * tipped drawing sits in a frame that fades in from the panel's left and top as
 * far as `fade` names, in place of the group's own mask.
 */
export function tilter(
  sc: Scene,
  at: Point,
  fade: { left: number; top: number },
  group: SVGGElement,
  panel: Box
): (angle: number) => void {
  const { frame, sheet, view } = behind(sc, at, fade, panel)
  const slot = sc.g()
  group.before(slot)
  const mask = group.getAttribute('mask')!
  return angle => {
    const tipped = angle > 0.01
    // The frame's z-index of -1 paints behind its layer's ground once the layer
    // loses its isolation, which a restyle or a move of the drawing does.
    if (tipped) frame.parentElement!.style.isolation = 'isolate'
    if (tipped !== (group.parentNode === view)) {
      if (tipped) {
        group.removeAttribute('mask')
        view.append(group)
      } else {
        group.setAttribute('mask', mask)
        slot.after(group)
      }
    }
    sheet.style.transform = tipped
      ? `perspective(${fx((TILT.distance * sheet.clientWidth) / 1600)}px) rotateX(${angle.toFixed(3)}deg)`
      : ''
  }
}
