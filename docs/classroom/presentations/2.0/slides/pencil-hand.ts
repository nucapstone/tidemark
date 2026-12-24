/**
 * Words inked letter by letter: each letter uncovered by a zigzag of strokes
 * across it, left to right, at the hand's pace.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { fx, put } from './motion.ts'
import { along } from './pencil-marks.ts'
import type { Pencil } from './pencil.ts'

/**
 * How the point bobs as it writes: the units it moves either way, the second on
 * the slide's clock its wave starts from, and the seconds a radian of it takes.
 */
const BOB = { height: 3, start: 0.01, turn: 0.023 } as const
/**
 * How long a written letter takes: a base, and more for each unit of its
 * width, and the pause a space leaves, all in seconds.
 */
const INK = { perWidth: 0.0014, space: 0.07, base: 0.03 } as const

/**
 * One line of words inked letter by letter: each letter uncovered by a zigzag
 * of strokes across it, left to right, at the hand's pace.
 */
export class Written {
  duration = 0
  readonly text: SVGTextElement
  #glyphs: { at: number; box: DOMRect; duration: number; path: SVGPathElement; share: number }[] = []
  readonly #mask: SVGMaskElement
  readonly #sc: Scene
  readonly #pencil: Pencil
  #since = 0

  constructor(pencil: Pencil, sc: Scene, text: SVGTextElement, mask: SVGMaskElement) {
    this.#pencil = pencil
    this.#sc = sc
    this.text = text
    this.#mask = mask
  }

  /**
   * Measures each letter and lays out the strokes that uncover it, inked at once
   * as far as the line has come.
   */
  fit(): void {
    const words = this.text.textContent ?? ''
    // Every box is read before the first write, so one layout serves the line.
    const boxes = Array.from({ length: words.length }, (_, index) =>
      words[index] === ' ' ? null : this.#extent(index)
    )
    this.#mask.replaceChildren()
    this.#glyphs = []
    let at = 0
    for (const [index, box] of boxes.entries()) {
      if (words[index] === ' ') at += INK.space
      if (!box) continue
      const pad = 3
      const count = Math.max(2, Math.ceil((box.width + 2 * pad) / 7))
      const step = (box.width + 2 * pad) / count
      const slant = box.height * 0.16
      const d = along(count, (_, point) => [
        box.x - pad + point * step + (point % 2 ? 0 : slant),
        point % 2 ? box.y + box.height : box.y
      ])
        .map(([x, y]) => `${fx(x)} ${fx(y)}`)
        .join('L')
      const path = this.#sc.el(
        'path',
        {
          class: 'tk-uncover',
          d: `M${d}`,
          pathLength: 1,
          stroke: 'white',
          'stroke-width': fx(step * 1.9 + 3),
          visibility: 'hidden'
        },
        this.#mask
      )
      const duration = INK.base + INK.perWidth * box.width
      this.#glyphs.push({ at, box, duration, path, share: -1 })
      at += duration
    }
    this.duration = at
    this.#ink()
  }

  #extent(index: number): DOMRect | null {
    try {
      return this.text.getExtentOfChar(index)
    } catch {
      return null
    }
  }

  /**
   * Writes the line as it stands `now`, once it began at `from`.
   */
  run(now: number, from: number): void {
    this.#since = now - from
    this.#ink()
    const bob = BOB.height * Math.sin((now - BOB.start) / BOB.turn)
    for (const { at, box, share } of this.#glyphs) {
      if (share > 0 && share < 1) {
        this.#pencil.reach(box.x + share * box.width, box.y + box.height * 0.62 + bob, from + at)
      }
    }
  }

  #ink(): void {
    const begun = this.#since > 0 && this.#glyphs.length > 0
    this.text.setAttribute('opacity', begun ? '1' : '0')
    let whole = true
    for (const glyph of this.#glyphs) {
      const share = clamp((this.#since - glyph.at) / glyph.duration)
      whole &&= share === 1
      if (share !== glyph.share) {
        glyph.share = share
        glyph.path.setAttribute('visibility', share > 0 ? 'visible' : 'hidden')
        glyph.path.style.strokeDasharray = `${share.toFixed(4)} 2`
      }
    }
    // The line wears its mask only while it is part written, since an engine draws a mask on a clear line too.
    if (begun && !whole) put(this.text, 'mask', `url(#${this.#mask.id})`)
    else this.text.removeAttribute('mask')
  }
}
