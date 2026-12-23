/**
 * The words slide 1 sets on the land: the question, quoted as it is asked, and
 * the partner's credit under it.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { opacityOf } from '../../stage/svg.ts'
import { put } from './motion.ts'
import { since, spring } from './opening-motion.ts'
import { type Paint, rise } from './opening-parts.ts'
import { SAID, heard } from './opening-said.ts'

/**
 * The quote's left edge, its first baseline, the lines' pitch, and its lines.
 */
const QUOTE = {
  left: 152,
  pitch: 90,
  rows: ['Could SWOT one day', 'stand in for', 'the survey at', 'a new gauge?'],
  top: 290
} as const

/**
 * One of the quote's marks, turned from `turn` degrees and grown into place by
 * a spring released at `from` milliseconds, about the middle of its text box.
 */
function quoteMark(sc: Scene, glyph: string, cls: string, [x, y]: [number, number], turn: number) {
  const mark = sc.text(x, y, glyph, cls)
  let middle: readonly [number, number] = [0, 0]
  const measure = (): void => {
    const box = mark.getBBox()
    middle = [box.x + box.width / 2, box.y + box.height / 2]
  }
  const paint = (ms: number, from: number): void => {
    const share = spring(ms - from, 0.35, 800)
    const [cx, cy] = middle
    mark.style.opacity = opacityOf(clamp(share))
    put(
      mark,
      'transform',
      `translate(${cx} ${cy}) rotate(${turn * (1 - share)}) scale(${lerp(0.4, 1, share)}) translate(${-cx} ${-cy})`
    )
  }
  return { mark, measure, paint }
}

/**
 * The partner's credit under the quote, a line at a time on her name.
 */
export function credit(sc: Scene): Paint {
  const rows = [
    sc.text(QUOTE.left, 690, 'IN PARTNERSHIP WITH', 'tk-label tk-partner-label tk-halo'),
    sc.text(QUOTE.left, 736, 'Dr. Hannah Baranes', 'tk-partner tk-halo'),
    sc.text(QUOTE.left, 774, 'Gulf of Maine Research Institute', 'tk-partner tk-partner-lab tk-halo')
  ]
  return ms => {
    rows.forEach((row, index) => rise(row, ms, SAID.baranes * 1000 - 200 + index * 160, 14))
  }
}

/**
 * The quote on the land, each word arriving as it is asked, its two marks
 * springing in before the first word and after the last.
 */
export function quote(sc: Scene): Paint {
  const rows = QUOTE.rows.map((_, index) =>
    sc.text(QUOTE.left, QUOTE.top + index * QUOTE.pitch, '', 'tk-quote tk-halo')
  )
  const words = QUOTE.rows.flatMap((row, index) =>
    row.split(' ').map((word, place) => sc.el('tspan', { text: place ? ` ${word}` : word }, rows[index]!))
  )
  const could = SAID.quote[0] * 1000
  const shown = SAID.quote.map(second => second * 1000)
  const open = quoteMark(sc, '“', 'tk-quote-mark tk-end tk-halo', [QUOTE.left - 12, QUOTE.top + 52], -70)
  const last = rows.at(-1)!
  const close = quoteMark(sc, '”', 'tk-quote-mark tk-halo', [QUOTE.left + 428, QUOTE.top + 3 * QUOTE.pitch + 92], 70)
  let fitted = false
  const fit = (): void => {
    const length = last.getComputedTextLength()
    put(close.mark, 'x', (QUOTE.left + length + 14).toFixed(1))
    open.measure()
    close.measure()
    // A stage not on screen measures nothing, and a face still loading measures its fallback.
    fitted = length > 0 && document.fonts?.status !== 'loading'
  }
  // The `ready` getter resolves every style, as the next frame does anyway.
  requestAnimationFrame(() => void document.fonts?.ready.then(fit))

  return ms => {
    const run = heard(ms)
    words.forEach((word, index) => {
      const share = 1 - (1 - since(run, heard(shown[index]!), 260)) ** 2
      word.style.fillOpacity = word.style.strokeOpacity = opacityOf(share)
    })
    words[1]!.classList.toggle('tk-op-swot-word', ms >= shown[1]!)
    words[8]!.classList.toggle('tk-op-survey-word', ms >= shown[8]!)
    if (!fitted) fit()
    open.paint(ms, could - 510)
    close.paint(ms, shown.at(-1)! + 200)
  }
}
