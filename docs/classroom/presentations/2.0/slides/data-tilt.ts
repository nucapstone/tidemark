/**
 * The tip slide 6's map takes while the passes land on it, and the drawing of
 * its own it moves to for that.
 */
import type { Box, Point } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { RADIANS, fx } from './motion.ts'
import { EASE, run } from './timeline.ts'

/**
 * How far the map tips back in degrees under the passes, its perspective in
 * stage units (1400 px on a stage 1920 px wide), and the seconds it takes to
 * level, starting `hold` seconds after the passes' landing span closes.
 */
export const TILT = { angle: 50, distance: (1400 * 1600) / 1920, hold: 0.6, level: 1.6 } as const

/**
 * The map's tip in degrees at `now`, with the passes' landing span closing at
 * `landed`.
 */
export const tiltAt = (now: number, landed: number): number =>
  TILT.angle * (1 - run(now, landed + TILT.hold, TILT.level, EASE.inOut))

/**
 * A stage x and y as a share of the drawing's width and height.
 */
const across = (x: number): string => `${fx(x / 16)}%`
const down = (y: number): string => `${fx(y / 9)}%`

/**
 * The drawing the tipped map moves to: a copy of the slide's, cut at its own
 * edges, on a sheet that tips about `at`, in a frame behind it that fades in
 * from `panel`'s left and top as far as `fade` names.
 */
function drawingOf(sc: Scene, [left, top]: Point, fade: { left: number; top: number }, [x, y]: Box) {
  const frame = document.createElement('div')
  const sheet = document.createElement('div')
  const view = sc.svg.cloneNode(false) as SVGSVGElement
  view.removeAttribute('aria-label')
  view.removeAttribute('role')
  view.setAttribute('aria-hidden', 'true')
  Object.assign(view.style, { height: '100%', overflow: 'hidden', width: '100%' })
  Object.assign(sheet.style, {
    inset: '0',
    position: 'absolute',
    transformOrigin: `${across(left)} ${down(top)}`
  })
  Object.assign(frame.style, {
    // Empty while the map lies flat, and Safari composites even an empty mask slowly.
    display: 'none',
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
 * Where a point of the flat map shows once it is tipped back `angle` degrees
 * about `at`.
 */
export function tipped([x, y]: Point, at: Point, angle: number): Point {
  const [dx, dy] = [x - at[0], y - at[1]]
  const turn = angle * RADIANS
  const near = 1 - (dy * Math.sin(turn)) / TILT.distance
  return [at[0] + dx / near, at[1] + (dy * Math.cos(turn)) / near]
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
  const { frame, sheet, view } = drawingOf(sc, at, fade, panel)
  const slot = sc.g()
  group.before(slot)
  const mask = group.getAttribute('mask')!
  return angle => {
    const tipping = angle > 0.01
    // The frame's z-index of -1 paints behind its layer's ground once the layer
    // loses its isolation, which a restyle or a move of the drawing does.
    if (tipping) frame.parentElement!.style.isolation = 'isolate'
    frame.style.display = tipping ? '' : 'none'
    if (tipping !== (group.parentNode === view)) {
      if (tipping) {
        group.removeAttribute('mask')
        view.append(group)
      } else {
        group.setAttribute('mask', mask)
        slot.after(group)
      }
    }
    sheet.style.transform = tipping
      ? `perspective(${fx((TILT.distance * sheet.clientWidth) / 1600)}px) rotateX(${angle.toFixed(3)}deg)`
      : ''
  }
}
