import type { VNode } from 'vue'

/**
 * The three buttons a Mac draws leading a window's title bar, in the palette's
 * red, yellow, and green, under a window in use.
 */
const LIT = ['bg-apricot', 'bg-eureka', 'bg-celadon'] as const

/**
 * The three buttons leading a window's title bar, each drawn at the size and
 * the shape `light` sets.
 */
export const lights = (light: string): VNode[] => LIT.map(lit => <i class={[light, lit]} />)
