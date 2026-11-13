import { type ComputedRef, type Ref, type VNode, computed, shallowRef } from 'vue'

import type { Family } from './page.ts'
import { portGlyph }   from './port.tsx'

/**
 * The canvas a detail of the filter is measured on, made at the first measure.
 */
let pen: CanvasRenderingContext2D | null = null
/**
 * Every detail measured once the faces have loaded, by its words.
 */
const WIDTHS = new Map<string, number>()
/**
 * How many times a face has finished loading on the page, which a render
 * measuring a detail reads, so it measures the detail again once the faces
 * load, and whether the page is listened to for them yet.
 */
const FACED   = shallowRef(0)
let listening = false

/**
 * The detail under a gauge's name on the filter's trigger, as the custom
 * properties the page sets name its face, its size, and its tracking, in the
 * small capitals.
 */
const CAPS = { face: '--vp-font-family-mono', size: '--tm-text-11.2', tracking: '--tm-tracking-0.1' } as const

/**
 * Reads the number a length the page sets opens on, without its unit.
 */
const amount = (length: string): number => Number(length.trim().replace(/[a-z]+$/u, ''))

/**
 * Measures a detail in the small capitals under a gauge's name, at the
 * tracking they keep between letters, rounded up to a whole pixel, and again
 * once the faces load.
 *
 * Returns:
 *   The width in pixels, or 0 where no page or no canvas stands.
 */
export function capsWidth(detail: string): number {
  if (typeof document === 'undefined') return 0
  const known = WIDTHS.get(detail)
  if (known) return known
  if (!listening) document.fonts.addEventListener('loadingdone', () => { FACED.value += 1 })
  listening = true
  void FACED.value
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return 0
  const styles = getComputedStyle(document.documentElement)
  const px     = amount(styles.getPropertyValue(CAPS.size))
  const em     = amount(styles.getPropertyValue(CAPS.tracking))
  pen.font = `${px}px ${styles.getPropertyValue(CAPS.face) || 'monospace'}`
  const text = detail.toUpperCase()
  const wide = Math.ceil(pen.measureText(text).width + em * px * text.length)
  if (document.fonts.check(pen.font)) WIDTHS.set(detail, wide)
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
