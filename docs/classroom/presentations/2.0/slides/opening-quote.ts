/**
 * The words slide 1 sets on the land: the question, quoted as it is asked, and
 * the partner's credit under it.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { opacityOf } from '../../stage/svg.ts'
import { since, spring } from './opening-motion.ts'
import { type Paint, rise } from './opening-parts.ts'
import { SAID } from './opening-said.ts'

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
  const paint = (ms: number, from: number): void => {
    const share = spring(ms - from, 0.35, 800)
    const box = mark.getBBox()
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
    mark.style.opacity = opacityOf(clamp(share))
    mark.setAttribute(
      'transform',
      `translate(${cx} ${cy}) rotate(${turn * (1 - share)}) scale(${lerp(0.4, 1, share)}) translate(${-cx} ${-cy})`
    )
  }
  return { mark, paint }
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
  // Each word follows the one before it by 60 ms at least
  const shown: number[] = []
  for (const second of SAID.quote) shown.push(Math.max((shown.at(-1) ?? could - 200) + 60, second * 1000))
  const open = quoteMark(sc, '“', 'tk-quote-mark tk-end tk-halo', [QUOTE.left - 12, QUOTE.top + 52], -70)
  const last = rows.at(-1)!
  const close = quoteMark(sc, '”', 'tk-quote-mark tk-halo', [QUOTE.left + 428, QUOTE.top + 3 * QUOTE.pitch + 92], 70)
  const fit = (): void => {
    close.mark.setAttribute('x', (QUOTE.left + last.getComputedTextLength() + 14).toFixed(1))
  }
  // The `ready` getter resolves every style, as the next frame does anyway.
  requestAnimationFrame(() => void document.fonts?.ready.then(fit))

  return ms => {
    words.forEach((word, index) => {
      const share = 1 - (1 - since(ms, shown[index]!, 260)) ** 2
      word.style.fillOpacity = word.style.strokeOpacity = opacityOf(share)
    })
    words[1]!.classList.toggle('tk-op-swot-word', ms >= shown[1]!)
    words[8]!.classList.toggle('tk-op-survey-word', ms >= shown[8]!)
    open.paint(ms, could - 550)
    fit()
    close.paint(ms, shown.at(-1)! + 200)
  }
}
