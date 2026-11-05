import * as svg                                      from '@tidemark/kit/drawing'
import { formatHex, formatHex8, interpolate, parse } from 'culori'
import type { CSSProperties, JSXElement, JSXNode }   from 'satori/jsx'
import { jsx }                                       from 'satori/jsx/jsx-runtime'

import { FACES }          from '../identity/faces.ts'
import { PREVIEW, TONES } from './schemas.ts'

/**
 * A drawing written as SVG, set as an image `width` by `height` pixels.
 */
const image = (markup: string, width: number, height: number, style: CSSProperties = {}): JSXElement =>
  jsx('img', {
    height : height,
    src    : `data:image/svg+xml;base64,${Buffer.from(markup).toString('base64')}`,
    style  : style,
    width  : width
  })

/**
 * A box taken out of the flow of the card and set with its top left at `x` and
 * `y`.
 */
export const at = (x: number, y: number, style: CSSProperties = {}): CSSProperties =>
  ({ left: x, position: 'absolute', top: y, ...style })

/**
 * A blur `deviation` wide, drawn with room past its element's box on every
 * side so the blur is not cut off at the box's edge.
 */
export const blur = (id: string, deviation: number): string => svg.el('filter', {
  'color-interpolation-filters' : 'sRGB',
  height                        : '220%',
  id                            : id,
  width                         : '220%',
  x                             : '-60%',
  y                             : '-60%'
}, [svg.el('feGaussianBlur', { stdDeviation: deviation })])

/**
 * A gradient's stop at `offset` in `color` at `opacity`.
 */
export const stop = (offset: number, color: string, opacity = 1): string =>
  svg.el('stop', { offset, 'stop-color': color, 'stop-opacity': svg.fixed(opacity, 3) })

/**
 * An element laid out as a flexible box, which every card aligns and centers
 * its parts by.
 */
export const box = (style: CSSProperties, ...children: JSXNode[]): JSXElement =>
  jsx('div', { children, style: { display: 'flex', ...style } })

/**
 * The drawing laid over the whole of the card's own ground, beneath whatever
 * the card sets on top.
 */
export function card(drawing: readonly string[], ground: string, ...children: JSXNode[]): JSXElement {
  const { height, width } = PREVIEW
  return box(
    { background: ground, height, overflow: 'hidden', position: 'relative', width },
    image(svg.root([0, 0, width, height], {}, drawing), width, height, at(0, 0)),
    ...children
  )
}

/**
 * A color at `opacity`, written as a hex carrying its alpha.
 */
export const faded = (color: string, opacity: number): string =>
  formatHex8({ ...parse(color)!, alpha: opacity })

/**
 * A mark redrawn in the colors `fills` gives each class it paints, in place of
 * the colors its own sheet gives them.
 */
export function inked(drawn: svg.Drawn, fills: Readonly<Record<string, string>>): string {
  const sheet = Object.entries(fills).map(([name, fill]) => `.${name}{fill:${fill}}`)
  return svg.root(drawn.box, {}, [svg.el('style', {}, sheet), drawn.inked])
}

/**
 * The fills a mark takes where its monogram and its water stand in one `hue`,
 * the glints taken 55 percent of the way toward the card's ink.
 */
export const fillsIn = (hue: string): Record<'g' | 'h' | 'm' | 'r', string> =>
  ({ g: mix(hue, TONES.ink, 0.45), h: hue, m: hue, r: hue })

/**
 * A mark as an image `width` pixels wide, redrawn in the colors `fills` gives
 * each class it paints.
 */
export function mark(
  drawn : svg.Drawn,
  fills : Readonly<Record<string, string>>,
  width : number,
  style : CSSProperties = {}
): JSXElement {
  return image(inked(drawn, fills), width, width * drawn.down / drawn.across, style)
}

/**
 * Mixes `share` of `one` into `other` in sRGB, written as a hex.
 */
export const mix = (one: string, other: string, share: number): string =>
  formatHex(interpolate([other, one], 'rgb')(share))

/**
 * Words in the mono face, `size` pixels tall with `spacing` of that size
 * between letters, struck a touch heavier than the face's own weight, as a
 * stamp strikes its lettering.
 */
export const mono = (
  content : string,
  color   : string,
  size    : number,
  spacing : number,
  style   : CSSProperties = {}
): JSXElement => box({
  WebkitTextStroke : `${svg.fmt(size * 0.03)}px ${color}`,
  color            : color,
  fontFamily       : FACES.numerals.family,
  fontSize         : size,
  letterSpacing    : size * spacing,
  lineHeight       : 1,
  ...style
}, content)

/**
 * A rule drawn round `box`, standing `inset` inside its edge.
 */
export const ruled = ([x, y, across, down]: svg.Box, inset: number, attributes: svg.Attributes): string =>
  svg.el('rect', {
    fill   : 'none',
    height : down - inset * 2,
    stroke : TONES.sand,
    width  : across - inset * 2,
    x      : x + inset,
    y      : y + inset,
    ...attributes
  })
