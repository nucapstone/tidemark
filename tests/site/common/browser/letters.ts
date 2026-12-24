import type { Page } from './page.ts'

/** A letter's ink, in the page's viewport pixels. */
interface Box {
  bottom: number
  left: number
  right: number
  top: number
}

/** An SVG text and the ink of each of its letters a reader can see. */
interface Word {
  ink: Box[]
  said: string
}

/** Reports whether two letters' ink overlaps by more than a pixel each way. */
function crossed(a: Box, b: Box): boolean {
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
  )
}

/** Reports whether two words say the same thing with their letters in one place. */
function doubled(a: Word, b: Word): boolean {
  return (
    a.said === b.said &&
    a.ink.length === b.ink.length &&
    a.ink.every(
      (letter, at) => Math.abs(letter.left - b.ink[at]!.left) < 1 && Math.abs(letter.top - b.ink[at]!.top) < 1
    )
  )
}

/**
 * Reads each SVG text under `selector` with its letters' ink, cut to the frame
 * of the first element matching it. It runs in the page, so it closes over
 * nothing outside itself.
 *
 * A letter's ink is what the canvas measures for it in its own face, set on the
 * baseline of the box a range gives it. Letters that a reader cannot see, at a
 * fifth of full opacity or less, hidden, unfilled, or past the frame, have none.
 */
function inkedWords(selector: string): Word[] {
  const frame = document.querySelector(selector)!.getBoundingClientRect()
  const pen = document.createElement('canvas').getContext('2d')!
  const range = document.createRange()
  const letters = (run: Text, scale: number) => {
    const { fontFamily, fontSize, fontStyle, fontWeight, textTransform } = getComputedStyle(run.parentElement!)
    const size = CSSNumericValue.parse(fontSize).to('px').value * scale
    pen.font = `${fontStyle} ${fontWeight} ${size}px ${fontFamily}`
    return [...run.data.matchAll(/\S/gu)].flatMap(({ 0: letter, index }) => {
      range.setStart(run, index)
      range.setEnd(run, index + letter.length)
      const box = range.getClientRects()[0]
      if (!box) return []
      const ink = pen.measureText(textTransform === 'uppercase' ? letter.toUpperCase() : letter)
      const rise = ink.fontBoundingBoxAscent
      const baseline = box.top + (box.height * rise) / (rise + ink.fontBoundingBoxDescent)
      const left = Math.max(frame.left, box.left - ink.actualBoundingBoxLeft)
      const right = Math.min(frame.right, box.left + ink.actualBoundingBoxRight)
      const top = Math.max(frame.top, baseline - ink.actualBoundingBoxAscent)
      const bottom = Math.min(frame.bottom, baseline + ink.actualBoundingBoxDescent)
      return right > left && bottom > top ? [{ bottom, left, right, top }] : []
    })
  }
  return [...document.querySelectorAll<SVGTextElement>(`${selector} text`)].map(text => {
    const { a, b } = text.getScreenCTM() ?? new DOMMatrix()
    const runs = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    const ink = []
    while (runs.nextNode()) {
      const run = runs.currentNode as Text
      const { fill, fillOpacity, visibility } = getComputedStyle(run.parentElement!)
      let opacity = Number(fillOpacity)
      for (let node: Element | null = run.parentElement; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity)
      }
      if (opacity > 0.2 && visibility === 'visible' && fill !== 'none') {
        ink.push(...letters(run, Math.hypot(a, b)))
      }
    }
    return { ink, said: text.textContent }
  })
}

/**
 * Names each pair of words under `selector` whose letters' ink crosses, counting
 * a word drawn twice in one place once.
 */
export async function crossings(page: Page, selector: string): Promise<string[]> {
  const words = await page.evaluate(inkedWords, selector)
  const once = words.filter((word, index) => !words.slice(0, index).some(other => doubled(other, word)))
  return once.flatMap((a, index) =>
    once
      .slice(index + 1)
      .filter(b => a.ink.some(p => b.ink.some(q => crossed(p, q))))
      .map(b => `${a.said} | ${b.said}`)
  )
}
