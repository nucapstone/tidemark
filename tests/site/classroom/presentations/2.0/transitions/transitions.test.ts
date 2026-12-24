// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { SOUNDS } from '../../../../../../docs/classroom/presentations/2.0/talk/sounds.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { run, veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { FRAME, after, holding } from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf } from '../../../../common/presentations/audio.ts'
import { broken, framed, staged, staging, still, test } from '../../../../common/presentations/stage.ts'

/** The last moment a take draws, since at 1 it clears the veil and draws nothing. */
const LAST = 1 - 1e-6

/**
 * 2.0 slide `index` drawn at its first or last beat in a layer of its own on `frame`.
 */
function layered(frame: HTMLElement, beat: 'first' | 'last', index: number) {
  const scene = staged(SLIDES[index]!.slide, frame)
  scene.go(beat === 'first' ? 0 : scene.last, true)
  return scene
}

/**
 * A stage laid out for the 2.0 transition from slide `gap` into the next.
 */
function stacked(gap: number) {
  staging()
  const frame = framed()
  const scenes = [layered(frame, 'last', gap - 1), layered(frame, 'first', gap)] as const
  const [outgoing, incoming] = [scenes[0].svg.parentElement!, scenes[1].svg.parentElement!]
  return { frame, incoming, outgoing, scenes }
}

/**
 * The veil of the 2.0 transition out of slide `gap`, drawn at any millisecond
 * of its run, beside the slide it leaves.
 */
function veiled(gap: number) {
  const { frame, incoming, outgoing } = stacked(gap)
  const take = GAPS[gap - 1]!
  const draw = take.draw(veilIn(frame))

  return {
    outgoing,

    at(ms: number): Element[] {
      draw(ms / take.duration, incoming, outgoing)
      return [...frame.querySelectorAll('.tk-veil g[clip-path] > *')]
    }
  }
}

/**
 * How far each of the first three passes of the record falling into slide 8 has
 * drifted sideways once lifted, where the pass at place `k` of `count` stands
 * in the column of the pass at place `column(k, count)`.
 */
function recordDrifts(column: (k: number, count: number) => number): string[] {
  const { at, outgoing } = veiled(7)
  const passes = [...outgoing.querySelectorAll<SVGCircleElement>('circle.tk-rs-dot:not(.tk-rs-left)')]
  const across = passes.map(pass => pass.getAttribute('cx')!)
  passes.forEach((pass, k) => {
    pass.style.fill = `rgb(${k}, 0, 0)`
    pass.setAttribute('cx', across[column(k, passes.length)]!)
  })
  const chart = outgoing.querySelector<SVGSVGElement>('svg.tk-slide')!
  for (const part of [chart, chart.querySelector<SVGPathElement>('.tk-rs-curve')!]) {
    part.getScreenCTM = () => new DOMMatrix()
  }
  vi.spyOn(SVGGeometryElement.prototype, 'getPointAtLength').mockReturnValue(new DOMPoint(0, 0))
  const places = (ms: number): Map<string | null, number> =>
    new Map(at(ms).map(dot => [dot.getAttribute('fill'), Number(dot.getAttribute('cx'))]))
  const rest = places(0)
  const lifted = places(1300)
  return [0, 1, 2].map(k => (lifted.get(`rgb(${k}, 0, 0)`)! - rest.get(`rgb(${k}, 0, 0)`)!).toFixed(1))
}

describe('the passes falling into slide 8', () => {
  test.for([
    { column: (k: number) => k, order: 'their own' },
    { column: (k: number, count: number) => count - 1 - k, order: 'mirrored' }
  ])('drift by their place in the record with the passes in $order columns', ({ column }) => {
    expect(recordDrifts(column)).toStrictEqual(['5.1', '0.3', '4.8'])
  })
})

describe('the passes crossing the 2.0 talk', () => {
  test('lift from columns closed up to stand under the density curve', () => {
    const { at, outgoing } = veiled(7)
    const passes = [...outgoing.querySelectorAll('circle.tk-rs-dot:not(.tk-rs-left)')]
    // happy-dom leaves out the transform that rests every pass on one axis by the end of slide 7
    const base = 500
    const ceiling = base - 30
    for (const pass of passes) pass.setAttribute('cy', String(base))
    const chart = outgoing.querySelector<SVGSVGElement>('svg.tk-slide')!
    for (const part of [chart, chart.querySelector<SVGPathElement>('.tk-rs-curve')!]) {
      part.getScreenCTM = () => new DOMMatrix()
    }
    vi.spyOn(SVGGeometryElement.prototype, 'getPointAtLength').mockReturnValue(new DOMPoint(0, ceiling))

    const heights = at(121).map(dot => Number(dot.getAttribute('cy')))

    expect(heights).toHaveLength(passes.length)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(ceiling)
    expect(Math.min(...heights)).toBeLessThan(base)
  })

  test('swell by 45% on the low note and are all landed before the marks pulse together', () => {
    const { at } = veiled(8)
    const dots = (ms: number) => at(ms).filter(part => part.localName === 'circle')

    const radii = dots(0).map(dot => Number(dot.getAttribute('r')))
    const swells = dots(250).map((dot, k) => (Number(dot.getAttribute('r')) / radii[k]!).toFixed(2))
    const landed = dots(2065).map(dot => (dot as SVGElement).style.opacity)
    const marks = at(2065)
      .filter(part => part.localName === 'g')
      .map(mark => mark.getAttribute('transform')!)

    expect([new Set(swells), new Set(landed)]).toStrictEqual([new Set(['1.45']), new Set(['0'])])
    expect(marks.filter(transform => transform.endsWith('scale(1.120)'))).toHaveLength(marks.length)
  })

  test.for([1, 8])('read every style before a mark joins the veil out of slide %d', gap => {
    const { frame, incoming, outgoing } = stacked(gap)
    const draw = GAPS[gap - 1]!.draw(veilIn(frame))
    const layer = frame.querySelector('.tk-veil g[clip-path]')
    const reads = vi.spyOn(globalThis, 'getComputedStyle')
    const joins = vi.spyOn(Element.prototype, 'append')

    draw(0, incoming, outgoing)

    const joined = joins.mock.invocationCallOrder.filter((_, call) => joins.mock.contexts[call] === layer)
    expect(layer!.querySelectorAll('circle').length).toBeGreaterThan(0)
    expect(Math.max(...reads.mock.invocationCallOrder)).toBeLessThan(Math.min(...joined))
  })
})

describe('the passes falling back onto slide 8', () => {
  test('drop back onto slide 8 as its count takes each in, and are gone once landed', () => {
    staging()
    const scene = staged(SLIDES[7]!.slide, framed())
    scene.go(0, false, 0)
    const falling = (ms: number): number => {
      scene.frame(ms)
      const drops = [...scene.svg.querySelectorAll('ellipse.tk-ys-fill')]
      const passes = drops[0]!.parentElement!.querySelectorAll(':scope > circle.tk-ys-fill')
      const shown = drops
        .map((drop, k) => ({ drop, pass: passes[k]! }))
        .filter(({ drop }) => Number(drop.getAttribute('opacity')) > 0)
      expect(shown.filter(({ pass }) => pass.getAttribute('opacity') === '1')).toStrictEqual([])
      return shown.length
    }

    expect(falling(0)).toBe(0)
    expect(falling(600)).toBeGreaterThan(0)
    expect(falling(8000)).toBe(0)
  })
})

describe('each 2.0 transition', () => {
  test.for(GAPS.map((take, gap) => ({ gap: gap + 1, name: take.name, take })))(
    'carries slide $gap into the next as $name, with its sound, until the next stands alone',
    async ({ gap, take }) => {
      const audio = hearing({ sounds: SOUNDS })
      const { frame, incoming, outgoing } = stacked(gap)
      const running = run(frame, outgoing, incoming, take)
      const odd = await [1, 2, 3].reduce(async (done: Promise<string[]>) => {
        const seen = await done
        await after(take.duration / 4)
        return [...seen, ...[...frame.querySelectorAll('svg')].flatMap(broken)]
      }, Promise.resolve([]))
      const covered = frame.querySelector('.tk-veil') !== null
      await after(take.duration / 4 + FRAME)
      await running
      const left = [frame.querySelector('.tk-veil'), incoming.style.clipPath, outgoing.style.opacity]
      expect([odd, covered, left, audio.tones()]).toStrictEqual([
        [],
        true,
        [null, '', ''],
        tonesOf(SOUNDS.transitions[take.cue]!)
      ])
    }
  )
})

describe('what a 2.0 transition draws on its veil', () => {
  test('holds each slide as a compositing layer until the passes streaming into slide 9 land', () => {
    const { frame, incoming, outgoing } = stacked(8)
    const draw = GAPS[7]!.draw(veilIn(frame))
    const layers = (): string[] => [incoming, outgoing].map(slide => slide.style.willChange)
    draw(0.5, incoming, outgoing)
    const during = layers()
    draw(1, incoming, outgoing)
    expect([during, layers()]).toStrictEqual([
      ['transform', 'transform'],
      ['', '']
    ])
  })

  test('flies the craft that rules the page as an open outline at the stage’s weight', () => {
    const { frame, incoming, outgoing } = stacked(4)
    const veil = veilIn(frame)
    GAPS[3]!.draw(veil)(0.5, incoming, outgoing)
    const parts = [...veil.querySelectorAll<SVGElement>('g.craft path, g.craft rect')]
    expect(new Set(parts.map(({ style }) => `${style.fill} ${style.stroke} ${style.strokeWidth}`))).toStrictEqual(
      new Set(['none var(--tm-ink) 2.2px'])
    )
  })

  test('fades each slide on its own layer while the page is ruled, and drops the layers at the end', () => {
    const { frame, incoming, outgoing } = stacked(4)
    const draw = GAPS[3]!.draw(veilIn(frame))
    const layers = (at: number): string[] => {
      draw(at, incoming, outgoing)
      return [incoming.style.willChange, outgoing.style.willChange]
    }
    expect([layers(0), layers(LAST), layers(1)]).toStrictEqual([
      ['transform', 'transform'],
      ['transform', 'transform'],
      ['', '']
    ])
  })

  test('lands the count on the casebook cover’s figure and hides the bands and edges it carries', () => {
    const { frame, incoming, outgoing } = stacked(9)
    const veil = veilIn(frame)
    GAPS[8]!.draw(veil)(LAST, incoming, outgoing)
    const count = [...veil.querySelectorAll('text[text-anchor="middle"]')].find(text => text.textContent === '4')!
    const bands = [...outgoing.querySelectorAll<SVGElement>('rect.tk-tg-band, path.tk-tg-edge')]
    expect([
      count.getAttribute('x'),
      count.getAttribute('y'),
      new Set(bands.map(band => band.style.visibility))
    ]).toStrictEqual(['81.0', '376.0', new Set(['hidden'])])
  })
})

describe('what the transitions out of slides 9 and 10 draw on their veils', () => {
  test('draws the staff’s numbers over the sea that fills the ledger', () => {
    const { frame, incoming, outgoing } = stacked(10)
    const veil = veilIn(frame)
    GAPS[9]!.draw(veil)(0, incoming, outgoing)
    const numbers = [...veil.querySelectorAll('text')]
    const sea = veil.querySelector('path[style*="fill"]')!
    expect([
      numbers.slice(0, 4).map(number => number.textContent),
      numbers.every(number => sea.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING)
    ]).toStrictEqual([['1', '2', '3', '4'], true])
  })

  test('paints the casebook inset over slide 9’s shore and lands each miss under the count', () => {
    const { frame, incoming, outgoing } = stacked(9)
    const veil = veilIn(frame)
    GAPS[8]!.draw(veil)(LAST, incoming, outgoing)
    const shore = veil.querySelector('.tk-tg-shore')!
    const marks = [...veil.querySelectorAll('circle[cx="18"]')].map(badge =>
      Array.from(badge.parentElement!.getAttribute('transform')!.matchAll(/[\d.]+/gu), hit => Number(hit[0]))
    )
    expect(shore.compareDocumentPosition(veil.querySelector('.plate')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(marks).toStrictEqual(
      [119.5, 179.5, 239.5, 299.5].map(x => [expect.closeTo(x, 0), expect.closeTo(550, 0), expect.closeTo(1, 2)])
    )
  })

  test('sets the ledger’s dividers a cell apart and leaves the next slide unmoved', () => {
    const { frame, incoming, outgoing } = stacked(10)
    const veil = veilIn(frame)
    const draw = GAPS[9]!.draw(veil)
    draw(LAST, incoming, outgoing)
    const rows = [...veil.querySelectorAll('path')]
      .map(path => path.getAttribute('d')!.split('L'))
      .filter(points => points.length === 16)
      .map(points => Number(points[0]!.split(' ')[1]))
    expect(rows).toStrictEqual(Array.from({ length: 26 }, (_, i) => 590 - 10 * i))
    draw(1, incoming, outgoing)
    expect(incoming.style.transform).toBe('')
  })
})

describe('a 2.0 transition cut short', () => {
  test('drops the veil and leaves the cue silent when interrupted before the first frame', async () => {
    const audio = hearing({ sounds: SOUNDS })
    const { frame, incoming, outgoing } = stacked(1)
    const stop = new AbortController()
    const running = run(frame, outgoing, incoming, GAPS[0]!, stop.signal)
    stop.abort()
    expect(frame.querySelector('.tk-veil')).toBeNull()
    await after(GAPS[0]!.duration + FRAME)
    await running
    expect(audio.tones()).toBe(0)
  })

  test.for(GAPS.map((take, index) => [index + 1, take] as const))(
    'leaves neither slide restyled when the change out of slide %i is interrupted',
    async ([gap, take]) => {
      hearing({ sounds: SOUNDS })
      const { frame, incoming, outgoing, scenes } = stacked(gap)
      // The slides' own frames pulse their parts, so they stop before the styles are read.
      still(scenes)
      const parts = [...frame.querySelectorAll<HTMLElement | SVGElement>('.tk-layer, .tk-layer *')]
      const before = parts.map(part => part.style.cssText)
      const changed = () =>
        parts
          .map((part, k) => [part.getAttribute('class'), before[k], part.style.cssText])
          .filter(([, was, is]) => was !== is)
      const stop = new AbortController()
      const running = run(frame, outgoing, incoming, take, stop.signal)
      await after(take.duration * 0.6)
      expect(changed()).not.toStrictEqual([])
      stop.abort()
      await running
      expect(changed()).toStrictEqual([])
    }
  )

  test('lands at once while the site’s drawings hold', async () => {
    await holding()
    const { frame, incoming, outgoing } = stacked(1)
    const running = run(frame, outgoing, incoming, GAPS[0]!)
    await after(20)
    await running
    expect(frame.querySelector('.tk-veil')).toBeNull()
  })
})
