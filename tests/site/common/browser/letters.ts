/**
 * Names each pair of words under `selector` whose letters' ink crosses inside
 * the first element matching it, counting a word drawn twice in one place once.
 * It runs in the page, so it closes over nothing outside itself.
 *
 * A letter's ink is what the canvas measures for it in its own face, set on the
 * baseline of the box a range gives it. Letters that a reader cannot see, at a
 * fifth of full opacity or less, hidden, unfilled, or past the frame, have none.
 */
export function crossings(selector: string): string[] {
  const frame = document.querySelector(selector)!.getBoundingClientRect()
  const pen = document.createElement('canvas').getContext('2d')!
  const range = document.createRange()
  const inked = (part: Element) => {
    const { fill, fillOpacity, visibility } = getComputedStyle(part)
    let opacity = Number(fillOpacity)
    for (let node: Element | null = part; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity)
    }
    return opacity > 0.2 && visibility === 'visible' && fill !== 'none'
  }
  const letters = (run: Text, scale: number) => {
    const { fontFamily, fontSize, fontStyle, fontWeight, textTransform } = getComputedStyle(run.parentElement!)
    pen.font = `${fontStyle} ${fontWeight} ${Number.parseFloat(fontSize) * scale}px ${fontFamily}`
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
  const words = [...document.querySelectorAll<SVGTextElement>(`${selector} text`)].map(text => {
    const { a, b } = text.getScreenCTM() ?? new DOMMatrix()
    const runs = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    const ink = []
    while (runs.nextNode()) {
      const run = runs.currentNode as Text
      if (inked(run.parentElement!)) ink.push(...letters(run, Math.hypot(a, b)))
    }
    return { ink, said: text.textContent }
  })
  const once = words.filter(
    (word, index) =>
      !words
        .slice(0, index)
        .some(
          other =>
            other.said === word.said &&
            other.ink.length === word.ink.length &&
            other.ink.every(
              (letter, at) =>
                Math.abs(letter.left - word.ink[at]!.left) < 1 && Math.abs(letter.top - word.ink[at]!.top) < 1
            )
        )
  )
  return once.flatMap((a, index) =>
    once
      .slice(index + 1)
      .filter(b =>
        a.ink.some(p =>
          b.ink.some(
            q =>
              Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 &&
              Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1
          )
        )
      )
      .map(b => `${a.said} | ${b.said}`)
  )
}
