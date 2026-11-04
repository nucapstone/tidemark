import type { VNode } from 'vue'

/**
 * The three buttons a Mac draws leading a window's title bar, in the palette's
 * red, yellow, and green, under a window in use.
 */
const LIT = ['bg-apricot', 'bg-eureka', 'bg-celadon'] as const
/**
 * The gray a Mac draws a window's buttons in while another window stands in
 * front of it.
 */
const UNLIT = { backgroundColor: 'color-mix(in srgb, var(--tm-quiet) var(--tm-share-30), var(--tm-raised))' }

/**
 * The three buttons leading a window's title bar, each drawn at the size and
 * the shape `light` sets, lit while the window is `on` and gray while another
 * stands in front of it.
 */
export const lights = (light: string, on = true): VNode[] =>
  LIT.map(lit => on ? <i class={[light, lit]} /> : <i class={light} style={UNLIT} />)
