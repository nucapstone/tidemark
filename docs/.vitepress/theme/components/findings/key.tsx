import { type ComputedRef, type Ref, type VNode, computed, shallowRef } from 'vue'

import type { Family } from './page.ts'
import { portGlyph }   from './port.tsx'

/**
 * The canvas a gauge's name is measured on, made at the first measure.
 */
let pen: CanvasRenderingContext2D | null = null
/**
 * Every name measured once the faces have loaded, by its words.
 */
const WIDTHS = new Map<string, number>()
/**
 * How many times a face has finished loading on the page, which a render
 * measuring a name reads, so it measures the name again once the display
 * face loads, and whether the page is listened to for them yet.
 */
const FACED   = shallowRef(0)
let listening = false

/**
 * Measures a gauge's name in the display face at 16 px, rounded up to a
 * whole pixel and at least 84 px, so the key's words stand on whole pixels
 * from the first render, and again once the faces load.
 */
export function wholeWidth(name: string): number {
  if (typeof document === 'undefined') return 96
  const known = WIDTHS.get(name)
  if (known) return known
  if (!listening) document.fonts.addEventListener('loadingdone', () => { FACED.value += 1 })
  listening = true
  void FACED.value
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return 96
  const display = getComputedStyle(document.documentElement).getPropertyValue('--tm-font-display')
  pen.font = `16px ${display || 'serif'}`
  const wide = Math.max(84, Math.ceil(pen.measureText(name).width))
  if (document.fonts.check(pen.font)) WIDTHS.set(name, wide)
  return wide
}

/**
 * Draws the port the filter opens on for the pass the page shows, smaller in a
 * `narrow` window, drawn again only once the pass or the window changes.
 */
export const usePort = (family: Family, narrow: Ref<boolean>): ComputedRef<VNode> =>
  computed(() => {
    const [width, height] = narrow.value ? [84, 52] as const : [104, 60] as const
    return portGlyph(family.trace.value, width, height)
  })
