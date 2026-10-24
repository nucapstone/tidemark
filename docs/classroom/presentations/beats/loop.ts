/**
 * One frame loop for every scene on the page, paused while nothing moves, and
 * one clock for the page, so the water runs on unbroken from one slide to the
 * next.
 */
import { useRafFn } from '@vueuse/core'

import { useMotion } from '../../../.vitepress/theme/motion.ts'

/**
 * Whatever the loop draws on every frame, handed the frame's time.
 */
export interface Framed {
  frame(now: number): void
}

const BORN   = performance.now()
const MOTION = useMotion()
const SCENES = new Set<Framed>()
const RUN    = useRafFn(({ timestamp }) => {
  for (const scene of SCENES) scene.frame(timestamp)
}, { immediate: false })

/**
 * Draws `scene` on every frame until it is dropped.
 */
export function add(scene: Framed): void {
  SCENES.add(scene)
  RUN.resume()
}

/**
 * Stops drawing `scene`, pausing the loop once nothing is left to draw.
 */
export function drop(scene: Framed): void {
  SCENES.delete(scene)
  if (SCENES.size === 0) RUN.pause()
}

/**
 * Whether the site's drawings hold, by the viewer's own choice where the
 * browser keeps one and by their reduced-motion setting otherwise, which holds
 * every motion at its end.
 */
export const paused = (): boolean => MOTION.paused.value

/**
 * Seconds since the page loaded, held at zero while the site's drawings hold.
 */
export const seconds = (): number => paused() ? 0 : (performance.now() - BORN) / 1000
