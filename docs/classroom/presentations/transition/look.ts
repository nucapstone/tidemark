/**
 * A part's look read off the page: its colors, a blend between two, and a copy
 * of the part in the veil carrying its look.
 */
import { formatRgb, interpolate, parse } from 'culori'

import { clamp, node } from '../../../.vitepress/lib/shared/drawing/svg.ts'
import { matrixOf }    from './geometry.ts'

/**
 * Every property a copy reads off its part, so the two match to the pixel and
 * a take can hand one to the other.
 */
const LOOK = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'opacity', 'vector-effect', 'paint-order', 'font-family', 'font-size', 'font-weight',
  'font-style', 'letter-spacing', 'text-anchor'
] as const

/**
 * The colors from `from` to `to` in hundredths of the way, blended in sRGB
 * and made once, so a moment that blends them writes no new string.
 */
export function blend(from: string, to: string): (share: number) => string {
  const mixed = interpolate([parse(from) ?? 'black', parse(to) ?? 'black'], 'rgb')
  const steps = Array.from({ length: 101 }, (_, k) => formatRgb(mixed(k / 100)))
  return share => steps[Math.round(clamp(share) * 100)]!
}

/**
 * A color read off `part`'s computed `property`.
 */
export const colorOf = (part: Element, property: 'fill' | 'stroke'): string =>
  getComputedStyle(part)[property]

/**
 * A copy of `part` in the veil where it stands, under `parent`, its look read
 * off the page onto the copy.
 */
export function copyOf(part: SVGGraphicsElement, svg: SVGSVGElement, parent: Element): SVGGElement {
  const copy      = part.cloneNode(true) as SVGGraphicsElement
  const originals = [part, ...part.querySelectorAll('*')]
  const copies    = [copy, ...copy.querySelectorAll('*')]
  originals.forEach((original, index) => {
    const look = getComputedStyle(original)
    for (const key of LOOK) copies[index]!.setAttribute(key, look.getPropertyValue(key))
    for (const key of ['class', 'style', 'data-at']) copies[index]!.removeAttribute(key)
  })
  const placed = matrixOf(part.parentNode as SVGGraphicsElement, svg)
  const holder = node('g', { transform: placed.toString() }, parent)
  holder.append(copy)
  return holder
}
