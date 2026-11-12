import { type ComputedRef, type Ref, type VNode, computed, shallowRef } from 'vue'

import type { Family } from './page.ts'
import { portGlyph }   from './port.tsx'

/**
 * The canvas a line of the filter is measured on, made at the first measure.
 */
let pen: CanvasRenderingContext2D | null = null
/**
 * Every line measured once the faces have loaded, by its face and its words.
 */
const WIDTHS = new Map<string, number>()
/**
 * How many times a face has finished loading on the page, which a render
 * measuring a line reads, so it measures the line again once the faces
 * load, and whether the page is listened to for them yet.
 */
const FACED   = shallowRef(0)
let listening = false

/**
 * The two lines of the filter's trigger, each as the custom properties the
 * page sets name its face, its size, and its tracking: a gauge's name in the
 * display face at 16 px, and the detail under it in the small capitals.
 */
const LINES = {
  caps : { face: '--vp-font-family-mono', size: '--tm-text-11.2', tracking: '--tm-tracking-0.1' },
  name : { face: '--tm-font-display',     size: null,             tracking: null }
} as const

/**
 * Reads the number a length the page sets opens on, without its unit.
 */
const amount = (length: string): number => Number(length.trim().replace(/[a-z]+$/u, ''))

/**
 * Measures `words` on the canvas as the trigger's `line` sets them, rounded
 * up to a whole pixel, and again once the faces load.
 *
 * Returns:
 *   The width in pixels, or `null` where no page or no canvas stands.
 */
function measured(words: string, line: keyof typeof LINES): number | null {
  if (typeof document === 'undefined') return null
  const known = WIDTHS.get(`${line} ${words}`)
  if (known) return known
  if (!listening) document.fonts.addEventListener('loadingdone', () => { FACED.value += 1 })
  listening = true
  void FACED.value
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return null
  const { face, size, tracking } = LINES[line]
  const styles  = getComputedStyle(document.documentElement)
  const px      = size ? amount(styles.getPropertyValue(size)) : 16
  const em      = tracking ? amount(styles.getPropertyValue(tracking)) : 0
  pen.font = `${px}px ${styles.getPropertyValue(face) || 'serif'}`
  const text = line === 'caps' ? words.toUpperCase() : words
  const wide = Math.ceil(pen.measureText(text).width + em * px * text.length)
  if (document.fonts.check(pen.font)) WIDTHS.set(`${line} ${words}`, wide)
  return wide
}

/**
 * Measures a gauge's name in the display face at 16 px, at least 84 px, so
 * the key's words stand on whole pixels from the first render, and again
 * once the faces load.
 */
export const wholeWidth = (name: string): number => Math.max(84, measured(name, 'name') ?? 96)

/**
 * Measures a detail in the small capitals under a gauge's name, at the
 * tracking they keep between letters.
 */
export const capsWidth = (detail: string): number => measured(detail, 'caps') ?? 0

/**
 * Draws the port the filter opens on for the pass the page shows, smaller in a
 * `narrow` window, drawn again only once the pass or the window changes.
 */
export const usePort = (family: Family, narrow: Ref<boolean>): ComputedRef<VNode> =>
  computed(() => {
    const [width, height] = narrow.value ? [84, 52] as const : [104, 60] as const
    return portGlyph(family.trace.value, width, height)
  })
