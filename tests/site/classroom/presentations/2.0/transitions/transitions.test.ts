// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stage } from '../../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { BASE, BIG, ROW } from '../../../../../../docs/classroom/presentations/2.0/slides/next-data.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { SOUNDS } from '../../../../../../docs/classroom/presentations/2.0/talk/sounds.ts'
import { GAPS } from '../../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { run, veilIn } from '../../../../../../docs/classroom/presentations/transition/transition.ts'
import { FRAME, after, holding } from '../../../../common/harness/mounting.ts'
import { hearing, tonesOf } from '../../../../common/presentations/audio.ts'
import { broken, framed, staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The player a half second into an incoming transition, or the settled
 * drawing at the same time once the reader holds motion.
 */
function player() {
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => {
    view.dispose()
  })
  return {
    host,

    enter(slide: number) {
      view.place({ beat: 0, slide }, RECORDING.slides[slide]![0]! + 0.5, false, true)
    }
  }
}

/**
 * A layer on `frame` holding 2.0 slide `index` drawn at its first or last beat.
 */
function layered(frame: HTMLElement, beat: 'first' | 'last', index: number): HTMLElement {
  const scene = staged(SLIDES[index]!.slide, frame, index + 1)
  scene.go(beat === 'first' ? 0 : scene.last, true)
  return scene.svg.parentElement!
}

/**
 * A stage laid out for the 2.0 transition from slide `gap` into the next.
 */
function stacked(gap: number): { frame: HTMLElement; incoming: HTMLElement; outgoing: HTMLElement } {
  staging()
  const frame = framed()
  const outgoing = layered(frame, 'last', gap - 1)
  return { frame, incoming: layered(frame, 'first', gap), outgoing }
}

/**
 * The veil of the 2.0 transition from slide `gap`, with `paint` drawing it at
 * a share of the way through. A share of one hides the veil and draws nothing.
 */
function moving(gap: number) {
  const { frame, incoming, outgoing } = stacked(gap)
  const veil = veilIn(frame)
  const draw = GAPS[gap - 1]!.draw(veil)
  return {
    incoming,
    outgoing,
    veil,

    paint(share: number) {
      draw(share, incoming, outgoing)
    }
  }
}

describe('the columns of slide 11 stacking into slide 12’s bar', () => {
  test('rolls each line of the heading over in a window holding both lines whole', () => {
    const { incoming, outgoing, paint, veil } = moving(11)
    paint(0.999)
    const rolls = [...veil.querySelectorAll('g[clip-path^="url(#tkroll"]')]
    const titles = [outgoing, incoming].map(layer => layer.querySelector<SVGTextElement>('.tk-title')!)
    const edges = veil.querySelectorAll('clipPath rect')[1]!
    const top = Number(edges.getAttribute('y'))
    const bottom = top + Number(edges.getAttribute('height'))
    expect([
      rolls.map(roll => [...roll.children].map(line => line.textContent)),
      titles.map(title => title.getBBox()).every(({ height, y }) => y >= top && y + height <= bottom),
      titles.map(title => title.style.visibility)
    ]).toStrictEqual([
      [
        ['DISCUSSION', 'NEXT STEPS'],
        ['What didn’t work, and why', 'Where this goes next'],
        ['11', '12']
      ],
      true,
      ['hidden', 'hidden']
    ])
  })

  test('lands the three shaded areas as the two-color bar, one on another', () => {
    const { paint, veil } = moving(11)
    paint(0.999)
    const shades = [...veil.querySelectorAll('path[fill^="url"]')]
    const paths = shades.map(shade => shade.getAttribute('d')!)
    expect([
      shades.map(shade => shade.getAttribute('fill-opacity')),
      paths[0]!.startsWith(`M${BIG.x} ${BASE}V`),
      paths.at(-1)!.includes(`Q${BIG.x} ${BASE - BIG.h} `),
      [...veil.querySelectorAll('linearGradient stop')].map(stop => stop.getAttribute('offset'))
    ]).toStrictEqual([['1', '1', '1'], true, true, ['0', '1']])
  })
})

describe('slide 12’s rail bending into the coast', () => {
  test('starts as the rail with a ring at each of the ten passes, in place of the slide’s own', () => {
    const { outgoing, paint, veil } = moving(12)
    paint(0)
    const { points } = veil.querySelector('polyline')!
    const ends = [points.getItem(0), points.getItem(points.numberOfItems - 1)]
    const rings = [...veil.querySelectorAll('circle')]
    const across = rings.map(ring => Number(ring.getAttribute('cx'))).toSorted((a, b) => a - b)
    expect([
      ends.map(({ x }) => Math.round(x)),
      [rings.length, across[0], across.at(-1)],
      outgoing.querySelector<SVGPathElement>(`path[d^="M${ROW.rail} "]`)!.style.visibility
    ]).toStrictEqual([[ROW.rail, 1520], [10, ROW.hub0, ROW.newHub], 'hidden'])
  })

  test('ends bent off the straight line, every bead gone and the slide settled', () => {
    const { incoming, paint, veil } = moving(12)
    paint(0.999)
    const { points } = veil.querySelector('polyline')!
    const line = Array.from({ length: points.numberOfItems }, (_, i) => points.getItem(i))
    const [first, last] = [line[0]!, line.at(-1)!]
    const off = line.map(({ x, y }) =>
      Math.abs(y - first.y - ((last.y - first.y) * (x - first.x)) / (last.x - first.x)))
    expect([
      Math.max(...off) > 20,
      [...veil.querySelectorAll('circle')].filter(bead => bead.style.display !== 'none'),
      [Number(incoming.style.opacity), incoming.style.transform.startsWith('scale(1.0000')]
    ]).toStrictEqual([true, [], [1, true]])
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
      const veiled = frame.querySelector('.tk-veil') !== null
      await after(take.duration / 4 + FRAME)
      await running
      const left = [frame.querySelector('.tk-veil'), incoming.style.clipPath, outgoing.style.opacity]
      expect([odd, veiled, left, audio.tones()]).toStrictEqual([
        [],
        true,
        [null, '', ''],
        tonesOf(SOUNDS.transitions[take.cue]!)
      ])
    }
  )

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

  test('lands at once while the site’s drawings hold', async () => {
    await holding()
    const { frame, incoming, outgoing } = stacked(1)
    const running = run(frame, outgoing, incoming, GAPS[0]!)
    await after(20)
    await running
    expect(frame.querySelector('.tk-veil')).toBeNull()
  })
})

describe('the recorded transitions', () => {
  test('a stage with no width uses the fade until the next chapter', () => {
    const { enter, host } = player()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    for (const slide of [1, 2, 4, 5, 6, 7, 8, 9]) {
      enter(slide)
      const veil = host.querySelector<SVGSVGElement>('svg.tk-veil')!
      expect(broken(veil)).toStrictEqual([])
      expect(veil.lastElementChild!.childElementCount).toBe(0)
    }
  })

  test('missing SVG boxes leave a clean fade for the coin and the chart', () => {
    const { enter, host } = player()
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    for (const slide of [5, 9]) {
      enter(slide)
      const veil = host.querySelector<SVGSVGElement>('svg.tk-veil')!
      expect(broken(veil)).toStrictEqual([])
      expect(veil.lastElementChild!.childElementCount).toBe(0)
    }
  })

  test('holding motion removes both the veil and the departing slide on the same beat', async () => {
    const { enter, host } = player()
    enter(5)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(1)
    await holding()
    enter(5)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(0)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
    expect(host.querySelector<HTMLElement>('.tk-layer')!.style.clipPath).toBe('')
  })
})
