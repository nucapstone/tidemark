/**
 * The pencil slide 5 writes its edits with: the point following whatever
 * stroke is newest, and the strokes and words it makes.
 */
import type { Scene } from '../../beats/scene.ts'
import { fx } from './motion.ts'
import { PEN, Stroke, jit } from './pencil-marks.ts'
import { Written } from './pencil-hand.ts'

export { SHAPE, jit, Stroke } from './pencil-marks.ts'
export { Written } from './pencil-hand.ts'

/**
 * The pencil's body in wood and its graphite point, drawn from the tip.
 */
const BODY = 'M1 -9L6 -12L25 -41L18 -45Z'
/**
 * The hand's face, asked for by name since no page text waits on it until the
 * first words are set.
 */
const HAND = '1em Kalam'
const POINT = 'M0 0L1 -9L6 -12Z'

/**
 * The pencil and the marks it makes on one slide.
 */
export class Pencil {
  #count = 0
  #cur: { start: number; x: number; y: number } | null = null
  readonly #fits: (() => void)[] = []
  readonly #nib: SVGGElement
  readonly #sc: Scene

  constructor(sc: Scene) {
    this.#sc = sc
    this.#nib = sc.g({ opacity: 0 })
    sc.el('path', { class: 'tk-pencil-wood', d: BODY }, this.#nib)
    sc.el('path', { class: 'tk-pencil-point', d: POINT }, this.#nib)
    let measured = ''
    // Queued here, so it runs once the slide has drawn and made its first fits.
    queueMicrotask(() => {
      measured = this.#widths()
    })
    void Promise.all([document.fonts?.load?.(HAND), document.fonts?.ready]).then(
      () => this.#widths() !== measured && this.refit()
    )
  }

  /**
   * Runs `fit` now, and again where a face that loads changes a line's width.
   */
  fit(fit: () => void): void {
    fit()
    this.#fits.push(fit)
  }

  /**
   * Starts a frame with no stroke under way.
   */
  frame(): void {
    this.#cur = null
  }

  /**
   * Parks the pencil at the newest stroke's head, drawn over the slide.
   */
  place(): void {
    this.#nib.parentNode?.append(this.#nib)
    if (this.#cur) {
      this.#nib.setAttribute('transform', `translate(${fx(this.#cur.x)} ${fx(this.#cur.y)})`)
      this.#nib.setAttribute('opacity', '1')
    } else this.#nib.setAttribute('opacity', '0')
  }

  /**
   * Notes where a stroke begun at `start` has its head.
   */
  reach(x: number, y: number, start: number): void {
    if (!this.#cur || start >= this.#cur.start) this.#cur = { start, x, y }
  }

  refit(): void {
    for (const fit of this.#fits) fit()
  }

  /**
   * A stroke in `parent`.
   */
  stroke(parent: Element, width: number = PEN.width): Stroke {
    return new Stroke(this, this.#sc, parent, width)
  }

  /**
   * Words in the hand's face at `x` (or where `x` says, set again as the faces
   * load), `y`, each letter at a slight angle and baseline of its own.
   */
  write(
    x: number | (() => number),
    y: number,
    words: string,
    { anchor, cls = '', parent }: { anchor?: string; cls?: string; parent?: Element } = {}
  ): Written {
    const sc = this.#sc
    const index = ++this.#count
    const text = sc.text(
      typeof x === 'function' ? x() : x,
      y,
      words,
      `tk-hand ${cls}`,
      { 'text-anchor': anchor, opacity: 0 },
      parent
    )
    const id = sc.id(`hand${index}`)
    const mask = sc.el('mask', { height: 900, id, maskUnits: 'userSpaceOnUse', width: 1600, x: 0, y: 0 }, sc.defs)
    text.setAttribute('mask', `url(#${id})`)
    const seed = index * 53
    const dys = Array.from(words, (_, at) => 1.6 * jit(seed + at * 3))
    text.setAttribute('rotate', Array.from(words, (_, at) => fx(2.6 * jit(seed + 700 + at))).join(' '))
    text.setAttribute('dy', dys.map((dy, at) => fx(dy - (dys[at - 1] ?? 0))).join(' '))
    const written = new Written(this, sc, text, mask)
    this.fit(() => {
      if (typeof x === 'function') text.setAttribute('x', fx(x()))
      text.setAttribute(
        'transform',
        `rotate(${fx(-0.4 + 1.3 * jit(index * 17 + words.length))} ${text.getAttribute('x')} ${y})`
      )
      written.fit()
    })
    return written
  }

  /**
   * The width of every line of words on the slide, which a face that loads
   * changes.
   */
  #widths(): string {
    return Array.from(this.#sc.svg.querySelectorAll('text'), widthOf).join()
  }
}

/**
 * The width a line of words takes, or zero before it lays out.
 */
export function widthOf(text: SVGTextElement): number {
  try {
    return text.getComputedTextLength()
  } catch {
    return 0
  }
}
