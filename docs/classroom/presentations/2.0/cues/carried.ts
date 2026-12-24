/**
 * The last drop carries the words and the small marks away with the advancing
 * front. The coast and the card roll out together underneath them.
 */
import { cubicInOut, cubicOut, node, smoothstep } from '@tidemark/kit/drawing'

import { H, W } from '../../stage/schemas.ts'
import { opacityOf } from '../../stage/svg.ts'
import { matrixOf } from '../../transition/geometry.ts'
import { share } from './clock.ts'

export const HIT = 520
export const FAR = Math.hypot(W / 2, H / 2) + 60
const JOIN = 36
const LINE = 40

/**
 * The front reaches the far corners at 1.9 seconds.
 */
export const front = (ms: number): number => FAR * cubicOut(share(ms, HIT, 1900))

interface Piece {
  at: number
  d: number
  el: SVGGElement
  glyph?: true
  next?: Piece
  push: number
  ux: number
  uy: number
  x: number
  y: number
}

/**
 * The edge picks up a letter gradually within a narrow band about it.
 */
function lifted(x: number, w = JOIN): number {
  if (x <= -w) return 0
  return x >= w ? x : (x + w) ** 2 / (4 * w)
}

/**
 * A mark's distance from the impact sets the instant the crest reaches
 * it and the direction it travels in from then on.
 */
function piece(el: SVGGElement, x: number, y: number): Piece {
  const dx = x - W / 2
  const dy = y - H / 2
  const d = Math.hypot(dx, dy) || 1
  const at = HIT + (1900 - HIT) * (1 - Math.cbrt(1 - share(d - JOIN, 0, FAR)))
  return { at, d, el, push: 0, ux: dx / d, uy: dy / d, x, y }
}

/**
 * The duplicate drawing keeps the live slide's masks and strips its ids,
 * leaving each reference pointing to the one definition in the slide.
 */
function copyOf(part: SVGElement): SVGElement {
  const copy = part.cloneNode(true) as SVGElement
  copy.removeAttribute('id')
  for (const child of copy.querySelectorAll('[id]')) child.removeAttribute('id')
  return copy
}

/**
 * The letters farthest out first, each holding the nearest letter ahead of it
 * on its line out from the impact, which limits how far it can move.
 */
export function ordered<P extends { d: number; next?: P; ux: number; uy: number; x: number; y: number }>(
  unordered: readonly P[]
): P[] {
  const out = unordered.toSorted((a, b) => b.d - a.d)
  for (const [i, p] of out.entries()) {
    const next = out.slice(0, i).findLast(q => q.d > p.d && Math.abs((q.x - p.x) * p.uy - (q.y - p.y) * p.ux) < LINE)
    if (next) p.next = next
  }
  return out
}

/**
 * Reads each letter of `text`, and returns one function per letter that adds
 * its copy to `group`. The letters keep the colors and weights of their own
 * spans.
 */
function letters(text: SVGTextElement, svg: SVGSVGElement, group: SVGGElement): (() => Piece)[] {
  const matrix = matrixOf(text, svg)
  const line: (() => Piece)[] = []
  const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
  const count = text.getNumberOfChars()
  let index = 0
  for (let chunk = walk.nextNode(); chunk; chunk = walk.nextNode()) {
    const look = getComputedStyle(chunk.parentElement!)
    for (const char of chunk.textContent ?? '') {
      const i = index++
      if (!char.trim() || i >= count || look.visibility === 'hidden') continue
      const box = text.getExtentOfChar(i)
      const at = text.getStartPositionOfChar(i)
      const mid = matrix.transformPoint({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
      const styles = [
        'fill',
        'stroke',
        'stroke-width',
        'paint-order',
        'font-family',
        'font-size',
        'font-weight',
        'font-style',
        'letter-spacing',
        'opacity'
      ].map(key => [key, look.getPropertyValue(key)] as const)
      line.push(() => {
        const wrap = node('g', {}, group)
        const body = node('text', { text: char, transform: matrix.toString(), x: at.x, y: at.y }, wrap)
        for (const [key, value] of styles) body.style.setProperty(key, value)
        body.style.textAnchor = 'start'
        return { ...piece(wrap, mid.x, mid.y), glyph: true }
      })
    }
  }
  return line
}

/**
 * Every box and style is read before the first copy is added, since a read
 * after an addition lays the whole drawing out again. The ring carries only
 * the parts the last beat shows, keeping each in its original paint order.
 */
function partsOf(svg: SVGSVGElement, sheet: SVGGElement, pieces: SVGGElement): Piece[] {
  const copies: (() => Piece | undefined)[] = []
  const painted = 'path,rect,circle,ellipse,line,image,use,text'
  const shapes = svg.querySelectorAll<SVGGraphicsElement>(painted)
  for (const shape of shapes) {
    if (shape.closest('defs,mask,clipPath,pattern,symbol,[data-cue]') || !shape.getScreenCTM?.()) continue
    let alpha = 1
    for (let el: Element | null = shape; el !== svg && el; el = el.parentElement) {
      const look = getComputedStyle(el)
      if (look.display === 'none' || look.visibility === 'hidden') alpha = 0
      alpha *= Number(look.opacity || 1)
    }
    if (alpha < 0.05) continue
    if (shape instanceof SVGTextElement) {
      copies.push(...letters(shape, svg, pieces))
      continue
    }
    const m = matrixOf(shape, svg)
    const box = shape.getBBox()
    const mid = m.transformPoint({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
    const wide = box.width * Math.hypot(m.a, m.b)
    const high = box.height * Math.hypot(m.c, m.d)
    if (wide * high < 1) continue
    const small = Math.max(wide, high) <= 120
    const chain: Element[] = []
    for (let el: Element | null = shape.parentElement; el && el !== svg; el = el.parentElement) {
      chain.push(el)
    }
    copies.push(() => {
      const body = node('g', {}, small ? pieces : sheet)
      let hold = body
      for (const group of chain.toReversed()) {
        const wrap = group.cloneNode(false) as SVGGElement
        wrap.removeAttribute('id')
        hold.append(wrap)
        hold = wrap
      }
      hold.append(copyOf(shape))
      return small ? piece(body, mid.x, mid.y) : undefined
    })
  }
  return copies.map(copy => copy()).filter(part => part !== undefined)
}

/** The front moves each mark radially from its place on the held slide. */
export function carried(svg: SVGSVGElement, sheet: SVGGElement, pieces: SVGGElement): (ms: number) => void {
  const parts = partsOf(svg, sheet, pieces)
  const glyphs = ordered(parts.filter(p => p.glyph))
  return ms => {
    sheet.setAttribute(
      'transform',
      `translate(800 450) scale(${1 + 0.24 * cubicInOut(share(ms, HIT, 2200))}) translate(-800 -450)`
    )
    sheet.style.opacity = opacityOf(1 - cubicInOut(share(ms, HIT + 80, 1900)))
    const r = front(ms)
    for (const p of parts) {
      const t = Math.max(0, ms - p.at) / 1000
      p.push = 0.4 * lifted(r - p.d) + (300 * t * t) / (1 + t)
    }
    for (const p of glyphs) {
      if (!p.next) continue
      const slack = 0.1 * (p.next.d - p.d)
      p.push -= lifted(p.push - p.next.push - slack, Math.min(12, slack))
    }
    for (const p of parts) {
      const k = p.push
      const gone = Math.max(smoothstep(share(k, 30, 300)), smoothstep(share(ms - p.at, 400, 1300)))
      p.el.style.display = gone >= 1 ? 'none' : ''
      if (gone >= 1) continue
      const scale = 1 - 0.55 * smoothstep(share(k, 0, 70))
      const angle = (p.ux >= 0 ? 1 : -1) * 0.07 * k
      p.el.setAttribute(
        'transform',
        `translate(${p.x + p.ux * k} ${p.y + p.uy * k}) rotate(${angle}) ` +
          `scale(${scale}) translate(${-p.x} ${-p.y})`
      )
      p.el.style.opacity = opacityOf(1 - gone)
    }
  }
}
