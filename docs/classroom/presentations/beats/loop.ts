/**
 * One frame loop for every scene on the page, run through the site's
 * `ticking` and paused while nothing is left to draw, and one clock for the
 * page, so the water runs on unbroken from one slide to the next.
 */
import { ticking }   from '../../../.vitepress/lib/shared/drawing/frames.ts'
import { useMotion } from '../../../.vitepress/theme/controls/motion.ts'

/**
 * Whatever the loop draws on every frame, handed the frame's time.
 */
export interface Framed {
  frame(now: number): void
}

const BORN   = performance.now()
const MOTION = useMotion()
const SCENES = new Set<Framed>()
const RUN    = ticking((_, now) => { SCENES.forEach(drawn, now) })

/**
 * Draws `scene` at the frame's time, which `forEach` hands it as `this`, so
 * the loop makes no iterator and no closure from one frame to the next.
 */
function drawn(this: number, scene: Framed): void {
  scene.frame(this)
}

/**
 * Draws `scene` on every frame until it is dropped.
 */
export function add(scene: Framed): void {
  SCENES.add(scene)
  RUN.start()
}

/**
 * Stops drawing `scene`, pausing the loop once nothing is left to draw.
 */
export function drop(scene: Framed): void {
  SCENES.delete(scene)
  if (SCENES.size === 0) RUN.stop()
}

/**
 * Whether the site's drawings hold, by the viewer's own choice where the
 * browser keeps one and by their reduced-motion setting otherwise, which holds
 * every motion at its end.
 */
export const paused = (): boolean => MOTION.paused.value

/**
 * Seconds since the page loaded at `now`, held at zero while the site's
 * drawings hold.
 */
export const seconds = (now = performance.now()): number => paused() ? 0 : (now - BORN) / 1000
