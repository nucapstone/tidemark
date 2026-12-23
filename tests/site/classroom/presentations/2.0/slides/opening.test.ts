// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { RECORDING, taken } from '../../../../../../docs/classroom/presentations/2.0/slides/opening-said.ts'
import { OPENING } from '../../../../../../docs/classroom/presentations/2.0/slides/opening.ts'
import { after } from '../../../../common/harness/mounting.ts'
import { staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The size each of the slide's text classes is set at, which no sheet sets in
 * this page.
 */
const SIZES: Readonly<Record<string, number>> = {
  'tk-byline-name': 30,
  'tk-partner': 28,
  'tk-quote': 76,
  'tk-quote-mark': 160
}

/**
 * Where `part`'s transforms and those above it put the point `[x, y]`.
 */
function placed(part: Element | null, [x, y]: [number, number]): [number, number] {
  if (!part || part.tagName === 'svg') return [x, y]
  const steps = [...(part.getAttribute('transform') ?? '').matchAll(/(\w+)\(([^)]*)\)/gu)]
  const point = steps.reduceRight<[number, number]>(
    ([px, py], [, name, list]) => {
      const [a = 0, b] = list!
        .trim()
        .split(/[\s,]+/u)
        .map(Number)
      if (name === 'translate') return [px + a, py + (b ?? 0)]
      if (name === 'scale') return [px * a, py * (b ?? a)]
      const turn = name === 'rotate' ? (a * Math.PI) / 180 : 0
      return [px * Math.cos(turn) - py * Math.sin(turn), px * Math.sin(turn) + py * Math.cos(turn)]
    },
    [x, y]
  )
  return placed(part.parentElement, point)
}

/**
 * Whether `part` or anything above it is faded out.
 */
function hidden(part: Element): boolean {
  const { opacity, fillOpacity } = (part as SVGElement).style
  if ([opacity, fillOpacity].some(value => value !== '' && Number(value) < 0.2)) return true
  return part.tagName !== 'svg' && part.parentElement !== null && hidden(part.parentElement)
}

/**
 * The box the letters of `text` cover, estimated from its size and length. A
 * quotation mark inks only the upper part of its glyph.
 */
function inked(text: SVGTextElement) {
  const name = Object.keys(SIZES).find(cls => text.classList.contains(cls))
  const size = name ? SIZES[name]! : 24
  const words = text.textContent!
  const wide = words.length * size * 0.45
  const x = Number(text.getAttribute('x') ?? 0) - (text.classList.contains('tk-end') ? wide : 0)
  const y = Number(text.getAttribute('y') ?? 0)
  const foot = name === 'tk-quote-mark' ? y - size * 0.4 : y + size * 0.2
  const [left, top] = placed(text, [x, y - size * 0.72])
  const [right, bottom] = placed(text, [x + wide, foot])
  return { bottom, left, right, top, words }
}

/**
 * Every pair of the slide's shown texts whose boxes cross.
 */
function crossings(svg: SVGSVGElement): string[] {
  const boxes = [...svg.querySelectorAll('text')]
    .filter(text => text.textContent!.trim() && !text.closest('defs'))
    .filter(text => !hidden(text) && ![...text.children].every(span => hidden(span) && text.children.length > 0))
    .map(inked)
  return boxes.flatMap((one, index) =>
    boxes
      .slice(index + 1)
      .filter(two => Math.min(one.right, two.right) - Math.max(one.left, two.left) > 2)
      .filter(two => Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 4)
      .map(two => `${one.words} | ${two.words}`)
  )
}

describe('the 2.0 opening slide', () => {
  test.for(OPENING.beats.map((name, beat) => ({ beat, name })))(
    'sets no text over another at the end of $name',
    async ({ beat }) => {
      staging()
      const scene = staged(OPENING)
      scene.go(beat, true)
      await after(100)
      expect(crossings(scene.svg)).toStrictEqual([])
    }
  )
})

/**
 * The slide drawn at the recorded talk's `second`, on the beat that holds it.
 */
function drawnAt(second: number): SVGSVGElement {
  staging()
  const scene = staged(OPENING)
  const take = taken(second)
  const beat = RECORDING.starts.findLastIndex(start => start <= take)
  scene.go(beat, false, 1000)
  scene.frame(1000 + (take - RECORDING.starts[beat]!) * 1000)
  return scene.svg
}

const opacity = (part: Element): number => Number((part as SVGElement).style.opacity)

describe('the 2.0 opening slide at a second of the recorded talk', () => {
  test.for([
    { second: 3.9, shown: 0, when: 'while the cue’s staff is still rising' },
    { second: 3.97, shown: 1, when: 'once the staff has closed' }
  ])('shows its own frame at opacity $shown $when', ({ second, shown }) => {
    expect(opacity(drawnAt(second).querySelector('.tk-neat')!.parentElement!)).toBe(shown)
  })

  test.for([
    { at: 'before it floats', height: 264, second: 18.41 },
    { at: 'halfway up', height: 188, second: 19.0615 },
    { at: 'once it has floated', height: 112, second: 19.72 }
  ])('holds the banner $height high $at', ({ height, second }) => {
    const band = drawnAt(second).querySelector('.tk-band')!
    expect(Number(band.getAttribute('height'))).toBeCloseTo(height, 0)
  })

  test('sends the first ripple out 760 ms after the slide is uncovered', () => {
    const ring = drawnAt(4.24).querySelector('.tk-op-ripple')!
    expect(Number(ring.getAttribute('rx'))).toBeCloseTo(180, 0)
  })
})

describe('the 2.0 opening chart at a second of the recorded talk', () => {
  test.for([
    { level: 1, second: 12.25, tide: 'high water' },
    { level: 0.35, second: 17.75, tide: 'low water' },
    { level: 0.675, second: 20.5, tide: 'half tide' },
    { level: 1, second: 23.25, tide: 'the next high water' }
  ])('holds the tide’s fringe at $level on $tide', ({ level, second }) => {
    const fringe = drawnAt(second).querySelector('g[mask][opacity]:not([class])')!
    expect(Number(fringe.getAttribute('opacity'))).toBeCloseTo(level, 2)
  })

  test.for([
    { at: 'before it leaves', second: 19.7, shown: 0, y: 108 },
    { at: 'as it leaves', second: 19.731, shown: 1, y: 108 },
    { at: 'as it lands', second: 30.04, shown: 1, y: 940 }
  ])('flies SWOT down the chart, $at', ({ second, shown, y }) => {
    const craft = drawnAt(second).querySelector('text.tk-op-swot')!.previousElementSibling!
    expect(opacity(craft)).toBe(shown)
    expect(Number(/ ([\d.]+)\)/u.exec(craft.getAttribute('transform')!)![1])).toBeCloseTo(y, 0)
  })

  test('draws the pass’s track running west as it goes south', () => {
    const track = drawnAt(30.04).querySelector('.tk-op-track')!.getAttribute('d')!
    const [west, north, east, south] = track.match(/-?[\d.]+/gu)!.map(Number)
    expect(south).toBeGreaterThan(north!)
    expect(east).toBeLessThan(west!)
  })

  test.for([
    { mark: 0, second: 26.8, shown: false, side: 'opening' },
    { mark: 0, second: 26.95, shown: true, side: 'opening' },
    { mark: 1, second: 30.15, shown: false, side: 'closing' },
    { mark: 1, second: 30.3, shown: true, side: 'closing' }
  ])('shows the $side quote mark at $second s: $shown', ({ mark, second, shown }) => {
    expect(opacity(drawnAt(second).querySelectorAll('.tk-quote-mark')[mark]!) > 0).toBe(shown)
  })

  test.for([
    { index: 0, second: 27.355, word: 'Could' },
    { index: 7, second: 29.021, word: 'the' },
    { index: 8, second: 29.187, word: 'survey' }
  ])('starts “$word” at $second s, three quarters in 130 ms later', ({ index, second }) => {
    const strength = (at: number): number =>
      Number(drawnAt(at).querySelectorAll<SVGElement>('.tk-quote tspan')[index]!.style.fillOpacity)
    expect(strength(second - 0.005)).toBe(0)
    expect(strength(second + 0.13)).toBeCloseTo(0.75, 2)
  })
})
