/**
 * The pieces the closing cue melts the last slide into: each visible line of
 * words split into its letters, each GitHub mark, the horizon, and the
 * wordmark's letters, each with the rate and the lag it melts at.
 */
import { node } from '../../../../.vitepress/lib/shared/svg.ts'

/**
 * A part of the slide that melts on its own: the group it is drawn in and that
 * group's place, its top in its own units and how far a stage unit runs in
 * them, where it stands on the stage, its opacity and, for a letter, the ink
 * its fill and stroke fade from, its rate and its lag, when it starts, and the
 * share of its melt last drawn.
 */
export interface Piece {
  alpha : number
  ink   : { fill: number, letter: SVGTextElement, stroke: number } | null
  lag   : number
  p     : number
  pose  : SVGTransform
  rate  : number
  start : number
  top   : number
  unit  : number
  wrap  : SVGGElement
  x     : number
  y     : number
}

/**
 * The look a letter keeps once it leaves its line to melt on its own, drawn at
 * geometric precision, so its font keeps one size as it stretches and the page
 * lays out no new size of it on every frame.
 */
const KEPT = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linejoin', 'paint-order',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-transform',
  'font-variant-numeric'
] as const

/**
 * Sets each letter of `text` apart in a group of its own inside `hold`,
 * where the line set it, keeping the line's look.
 */
function letters(text: SVGTextElement, hold: SVGGElement): [SVGGElement, NonNullable<Piece['ink']>][] {
  const style = getComputedStyle(text)
  const kept  = KEPT.map(key => `${key}:${style.getPropertyValue(key)}`)
  const look  = [...kept, 'text-anchor:start', 'text-rendering:geometricPrecision'].join(';')
  const set: [SVGGElement, NonNullable<Piece['ink']>][] = []
  for (let index = 0; index < text.getNumberOfChars(); index++) {
    const char = text.textContent[index]
    if (!char?.trim()) continue
    let at: DOMPoint
    try {
      at = text.getStartPositionOfChar(index)
    } catch {
      continue
    }
    const wrap   = node('g', {}, hold)
    const letter = node('text', { style: look, text: char, x: +at.x.toFixed(1), y: +at.y.toFixed(1) }, wrap)
    set.push([wrap, { fill: Number(style.fillOpacity), letter, stroke: Number(style.strokeOpacity) }])
  }
  return set
}

/**
 * How much of `part` shows, its own opacity and every group's above it, none
 * where it is hidden.
 */
function shown(part: Element, svg: SVGSVGElement): number {
  if (getComputedStyle(part).visibility === 'hidden') return 0
  let alpha = 1
  for (let at: Element | null = part; at && at !== svg; at = at.parentElement) {
    alpha *= Number(getComputedStyle(at).opacity)
  }
  return alpha
}

/**
 * A piece melting from `wrap` with what `known` gives, its rate and its lag
 * drawn from `random` in that order.
 */
export function pieceOf(
  wrap   : SVGGElement,
  known  : Pick<Piece, 'alpha' | 'ink' | 'top' | 'unit' | 'x' | 'y'>,
  random : () => number
): Piece {
  const pose = wrap.transform.baseVal.appendItem(wrap.ownerSVGElement!.createSVGTransform())
  const rate = 0.7 + random() * 0.65
  return { ...known, lag: random(), p: -1, pose, rate, start: 0, wrap }
}

/**
 * Splits every visible line of words into its letters where the line set
 * them, and each GitHub mark, the horizon, and the wordmark's letters into
 * pieces of their own inside `melt`, hiding what they came from, each piece's
 * rate and lag drawn from `random`.
 */
export function split(
  svg    : SVGSVGElement,
  slide  : SVGGElement,
  melt   : SVGGElement,
  random : () => number
): Piece[] {
  const pieces: Piece[] = []
  const base            = DOMMatrix.fromMatrix(svg.getScreenCTM()!.inverse())
  const held            = (part: SVGGraphicsElement): [SVGGElement, DOMMatrix] => {
    const m = base.multiply(DOMMatrix.fromMatrix(part.getScreenCTM()!))
    return [node('g', { transform: m.toString() }, melt), m]
  }
  const adopt = (wrap: SVGGElement, m: DOMMatrix, alpha: number, ink: Piece['ink']): void => {
    const box = wrap.getBBox()
    if (!box.width && !box.height) {
      wrap.remove()
      return
    }
    const at   = m.transformPoint({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
    const unit = 1 / Math.hypot(m.c, m.d)
    pieces.push(pieceOf(wrap, { alpha, ink, top: box.y, unit, x: at.x, y: at.y }, random))
  }
  for (const text of slide.querySelectorAll('text')) {
    const alpha = shown(text, svg)
    if (alpha < 0.02 || !text.textContent.trim()) continue
    const [hold, m] = held(text)
    for (const [wrap, ink] of letters(text, hold)) adopt(wrap, m, alpha, ink)
    text.style.visibility = 'hidden'
  }
  // The marks go after the words, and the wordmark's letters, from the symbol its mark uses, after the rest.
  for (const selector of ['.tk-github, .tk-horizon', '.tk-wordmark']) {
    const word = selector === '.tk-wordmark'
    for (const mark of slide.querySelectorAll<SVGGraphicsElement>(selector)) {
      const alpha = shown(mark, svg)
      if (alpha < 0.02) continue
      const [hold, m] = held(word ? mark : mark.parentNode as SVGGraphicsElement)
      const href      = word ? mark.querySelector('use')!.getAttribute('href')! : null
      const parts     = href ? svg.ownerDocument.querySelector(href)!.children : [mark]
      for (const part of parts) {
        const wrap = node('g', {}, hold)
        wrap.append(part.cloneNode(true))
        adopt(wrap, m, alpha, null)
      }
      mark.style.visibility = 'hidden'
    }
  }
  return pieces
}
