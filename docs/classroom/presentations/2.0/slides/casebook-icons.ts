/**
 * The marks slide 10 draws from: its labels, the talk's three icons, a label
 * led by its icon, the dimension slide 3 draws, and the small shapes the
 * pictograms share.
 */
import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'

/**
 * The hues a label takes, each as the style that overrides the label's own.
 */
export const HUE = {
  apricot: 'fill:var(--tm-apricot-text)!important',
  celadon: 'fill:var(--tm-celadon-text)!important',
  page: 'fill:var(--tm-page)!important',
  quiet: 'fill:var(--tm-quiet)!important',
  toronto: 'fill:var(--tm-deep)!important'
} as const

/**
 * How a label is set: its size, whether it stands in ink and on a halo, its
 * hue, and the end of it that `x` names.
 */
export interface Words {
  anchor?: 'end' | 'middle'
  halo?: boolean
  hue?: string
  ink?: boolean
  size?: number
}

const LABEL = 26
const ADVANCE = 0.7
/** Georgia's at-most sign, in em from the start of its baseline. */
const AT_MOST = 'M.558-.536V-.476L.189-.315L.558-.155V-.095L.082-.292V-.345L.552-.536ZM.082-.06H.558V0H.082Z'
/** Where the digits after the sign start, in em. */
const DIGITS = 0.89

/**
 * How wide `count` characters of a label stand at the label size.
 */
export const widthOf = (count: number): number => count * LABEL * ADVANCE

/**
 * A figure of `size` with its baseline starting at (`x`, `y`). A leading
 * at-most sign is drawn as a path and its character left unpainted, so the sign
 * has one shape on every system.
 */
export function figureAt(
  sc: Scene,
  parent: Element,
  x: number,
  y: number,
  words: string,
  size: number,
  attributes: Record<string, string>,
  ink: string = 'fill:var(--tm-ink)'
): SVGElement {
  if (!words.startsWith('≤ ')) return sc.text(x, y, words, 'tk-fig', attributes, parent)
  const group = sc.g({}, parent)
  sc.el('path', { d: AT_MOST, style: ink, transform: `translate(${x} ${y}) scale(${size})` }, group)
  const text = sc.text(x, y, '', 'tk-fig', attributes, group)
  sc.el('tspan', { 'fill-opacity': 0, text: '≤ ' }, text)
  sc.el('tspan', { text: words.slice(2), x: x + DIGITS * size }, text)
  return group
}

/**
 * A label of the mono capitals at `x` and `y`.
 */
export function label(
  sc: Scene,
  x: number,
  y: number,
  words: string,
  set: Words = {},
  parent?: Element
): SVGTextElement {
  const cls = `tk-label${set.ink ? ' tk-is-ink' : ''}${set.halo ? ' tk-halo' : ''}`
  const style = `font-size:${set.size ?? LABEL}px${set.hue ? `;${set.hue}` : ''}`
  return sc.text(x, y, words, cls, set.anchor ? { style: style, 'text-anchor': set.anchor } : { style }, parent)
}

/**
 * A number to one decimal as a path holds it.
 */
const dec = (value: number): string => value.toFixed(1)

/**
 * A line along a sine from `x0` to `x1`, `amp` high, a point each `step`.
 */
export function sine(x0: number, x1: number, y: number, amp: number, step: number, waves: number): string {
  let d = ''
  for (let x = x0; x <= x1 + 0.1; x += step)
    d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${(y + amp * Math.sin(x * waves)).toFixed(2)}`
  return d
}

/**
 * The style that turns a part gray, through a filter `name` defines, since
 * WebKit applies no CSS filter function to an SVG element.
 */
export function grayed(name: string, sc: Scene): string {
  const filter = sc.el(
    'filter',
    {
      'color-interpolation-filters': 'sRGB',
      filterUnits: 'userSpaceOnUse',
      height: 1500,
      id: sc.id(name),
      width: 1800,
      x: -100,
      y: -600
    },
    sc.defs
  )
  sc.el('feColorMatrix', { type: 'saturate', values: 0 }, filter)
  return `filter:url(#${filter.id})`
}

/**
 * Parts that scale and turn about their own centers.
 */
export function pivot(...parts: (SVGElement | readonly SVGElement[])[]): void {
  for (const part of parts.flat()) {
    part.style.transformBox = 'fill-box'
    part.style.transformOrigin = 'center'
  }
}

/**
 * A part moved to (`x`, `y`) and scaled `sx` across and `sy` down about the
 * origin its box sets. The transform is written as a style, since not every
 * engine applies a box's origin to the `transform` attribute.
 */
export function place(part: SVGElement, x: number, y: number, sx = 1, sy = sx): void {
  part.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`
}

const ARROW = { head: 16, tick: 10, wide: 5.5 } as const

/**
 * One slim head at (`x`, `y`) pointing down for a `k` of 1 and up for -1.
 */
export const head = (x: number, y: number, k: number): string =>
  `M${x} ${dec(y)}L${x - ARROW.wide} ${dec(y - k * ARROW.head)}Q${x} ${dec(y - k * ARROW.head * 0.78)} ${x + ARROW.wide} ${dec(y - k * ARROW.head)}Z`

/**
 * Slide 3's dimension from `y0` to `y1` at `x`: a shaft stopping short of two
 * slim filled heads with a witness tick across each end, as one path for the
 * shaft and ticks and one for the heads.
 */
export function dimension(x: number, y0: number, y1: number): { heads: string; line: string } {
  const k = Math.sign(y1 - y0) || 1
  const { head: h, tick } = ARROW
  const ticks = `M${x - tick} ${dec(y0)}H${x + tick}M${x - tick} ${dec(y1)}H${x + tick}`
  if (Math.abs(y1 - y0) < 2 * h) return { heads: '', line: ticks }
  return {
    heads: head(x, y0, -k) + head(x, y1, k),
    line: `M${x} ${dec(y0 + k * h * 0.7)}V${dec(y1 - k * h * 0.7)}${ticks}`
  }
}

/**
 * A stroke path in `style` at width `w`.
 */
export const stroke = (
  sc: Scene,
  parent: Element,
  d: string,
  style: string,
  w = 3,
  extra: Record<string, string | number> = {}
): SVGPathElement =>
  sc.el(
    'path',
    { d: d, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': w, style, ...extra },
    parent
  )

/**
 * A path filled in `style`.
 */
export const filled = (sc: Scene, parent: Element, d: string, style: string): SVGPathElement =>
  sc.el('path', { d, style }, parent)

/**
 * A gauge's target on its post, or a bare target ring, at (`x`, `y`).
 */
export const target = (sc: Scene, parent: Element, x: number, y: number, r = 12): SVGCircleElement =>
  sc.el('circle', { class: 'tk-gauge-target', cx: x, cy: y, r, style: 'stroke-width:3' }, parent)

/**
 * The talk's icons, each centered on the origin at `scale` of its size.
 */
export const ICON = {
  gauge(sc: Scene, parent: Element, scale = 1): SVGGElement {
    const group = sc.g({ transform: `scale(${scale})` }, parent)
    stroke(sc, group, 'M0 1V10', 'stroke:var(--tm-ink)', 2.5)
    sc.el('circle', { class: 'tk-gauge-target', cx: 0, cy: -4, r: 6, style: 'stroke-width:2.5' }, group)
    return group
  },
  station(sc: Scene, parent: Element, scale = 1, marker = false): SVGGElement {
    const group = sc.g({ transform: `scale(${scale})` }, parent)
    if (marker)
      sc.el(
        'circle',
        { cx: 0, cy: 0, r: 15, style: 'fill:var(--tm-page);stroke:var(--tm-celadon-shown);stroke-width:2.5' },
        group
      )
    sc.el(
      'path',
      {
        d: marker ? 'M-7 8V-1L0 -8L7 -1V8Z' : 'M-8 10V-2L0 -10L8 -2V10Z',
        style: 'fill:var(--tm-celadon-shown);stroke:var(--tm-ink);stroke-width:1.8;stroke-linejoin:round'
      },
      group
    )
    return group
  },
  swot(sc: Scene, parent: Element, scale = 1, inverse = false): SVGGElement {
    const group = sc.g({ transform: `scale(${scale})` }, parent)
    const craft = site.craft(group, 0.36)
    for (const part of craft.querySelectorAll<SVGElement>('path,rect')) {
      part.style.cssText = inverse ? 'fill:var(--cb-toronto);stroke:var(--tm-page);stroke-width:5' : 'stroke-width:5'
    }
    return group
  }
} as const

export type Icon = keyof typeof ICON

/**
 * An icon in a group of its own at (`x`, `y`), which the motion moves.
 */
export function placed(
  sc: Scene,
  parent: Element,
  icon: Icon,
  x: number,
  y: number,
  scale = 1,
  extra = false
): SVGGElement {
  const group = sc.g({ transform: `translate(${x} ${y})` }, parent)
  ICON[icon](sc, group, scale, extra)
  return group
}

/**
 * A label led by its icon, anchored at its right end `xr`: the icon stands
 * before the text, centered on the caps.
 */
export function tag(
  sc: Scene,
  parent: Element,
  xr: number,
  y: number,
  words: string,
  icon: Icon,
  set: Words,
  room = 22
): SVGGElement {
  const group = sc.g({}, parent)
  placed(sc, group, icon, xr - widthOf(words.length) - 12 - room / 2, y - 9, 1, set.ink)
  label(sc, xr, y, words, { ...set, anchor: 'end' }, group)
  return group
}

/**
 * A check or a cross on a disc, `ok` for the check.
 */
export function badge(sc: Scene, parent: Element, x: number, y: number, ok: boolean, r = 11): void {
  const group = sc.g({ transform: `translate(${x} ${y})` }, parent)
  sc.el(
    'circle',
    { r, style: `fill:var(--${ok ? 'cb-toronto' : 'tm-apricot-shown'});stroke:var(--tm-page);stroke-width:2.5` },
    group
  )
  const k = r / 11
  const d = ok
    ? `M${-5 * k} 0L${-1.5 * k} ${4 * k}L${5.5 * k} ${-4 * k}`
    : `M${-4 * k} ${-4 * k}L${4 * k} ${4 * k}M${4 * k} ${-4 * k}L${-4 * k} ${4 * k}`
  stroke(sc, group, d, 'stroke:var(--tm-page)', 2.6)
}
