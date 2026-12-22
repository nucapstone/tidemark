// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stage } from '../../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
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
  const scene = staged(SLIDES[index]!.slide, frame)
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

  test('stands the count over the casebook’s misses and hides the bands it carries', () => {
    const { frame, incoming, outgoing } = stacked(9)
    const veil = veilIn(frame)
    GAPS[8]!.draw(veil)(1, incoming, outgoing)
    const count = [...veil.querySelectorAll('text')].find(text => text.textContent === '4')!
    const bands = [...outgoing.querySelectorAll<SVGElement>('rect.tk-tg-band')]
    expect([
      count.getAttribute('x'),
      count.getAttribute('y'),
      new Set(bands.map(band => band.style.visibility))
    ]).toStrictEqual(['147.0', '357.0', new Set(['hidden'])])
  })

  test('sets the ledger’s dividers a cell apart and leaves the next slide unmoved', () => {
    const { frame, incoming, outgoing } = stacked(10)
    const veil = veilIn(frame)
    GAPS[9]!.draw(veil)(1, incoming, outgoing)
    const rows = [...veil.querySelectorAll('path')]
      .map(path => path.getAttribute('d')!.split('L'))
      .filter(points => points.length === 16)
      .map(points => Number(points[0]!.split(' ')[1]))
    expect(rows).toStrictEqual(Array.from({ length: 26 }, (_, i) => 590 - 10 * i))
    expect(incoming.style.transform).toBe('')
  })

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
