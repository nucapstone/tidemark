// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { firstBeatAt } from '../../../../../../docs/.vitepress/theme/components/talk/layers.ts'
import { RECORDING, SAID } from '../../../../../../docs/classroom/presentations/2.0/slides/data-said.ts'
import { DATA } from '../../../../../../docs/classroom/presentations/2.0/slides/data.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { IN_GAP } from '../../../../../../docs/classroom/presentations/stage/gauges.ts'
import { staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The seconds a beat of slide 6 has run at `seconds` of its recording.
 */
const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - RECORDING.starts[beat]!)

/**
 * Slide 6 on a layer of its own, drawn at any second of its recording.
 */
function drawn() {
  staging()
  const host = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  document.body.append(host)
  const scene = new Scene(host, DATA, { elapsed })
  onTestFinished(() => {
    scene.dispose()
  })
  return (second: number): HTMLElement => {
    const beat = RECORDING.starts.findLastIndex(start => start <= second)
    scene.go(beat, false, second * 1000)
    scene.frame(second * 1000)
    return host
  }
}

const one = (host: Element, selector: string): SVGElement => host.querySelector<SVGElement>(selector)!

const gaps = (spans: readonly number[]): string[] => spans.slice(1).map((at, k) => (at - spans[k]!).toFixed(2))

describe('slide 6 on the talk’s clock', () => {
  test('spans each beat exactly its stretch of the recording, its rest after', () => {
    const at = SLIDES.findIndex(({ slide }) => slide === DATA)
    const own = [...RECORDING.starts, RECORDING.total - SLIDES[at]!.rest!]

    expect(gaps(own)).toStrictEqual(gaps([firstBeatAt(at), ...TALK.slides[at]!.slice(1), TALK.voices![at]![1]!]))
  })
})

describe('the globe slide 6 falls from', () => {
  test('lights its sea from the upper left and draws Maine’s coast and the grid on it', () => {
    const host = drawn()(1)

    const light = one(host, 'radialGradient:has(.tk-dt-lit)')

    expect([light.getAttribute('cx'), light.getAttribute('cy')]).toStrictEqual(['758.5', '384.0'])
    expect(one(host, '.tk-dt-maine').getAttribute('d')).toContain('L')
    expect(one(host, '.tk-dt-grat').getAttribute('d')).toContain('L')
  })

  test.for([
    { day: '0', second: 0.3 },
    { day: '17', second: 2.83 },
    { day: '21', second: 3.4 }
  ])('counts day $day of the mesh at second $second', ({ day, second }) => {
    expect(one(drawn()(second), 'text.tk-fig-m').textContent).toBe(day)
  })

  test('carries Maine’s coast onto the map halfway down, ahead of the map’s own shore', () => {
    const at = drawn()
    const host = at(SAID.swaths - 0.3 + 0.65)
    const carried = one(host, '.tk-dt-carried')
    const falling = [
      carried.getAttribute('visibility'),
      one(host, '.tk-dt-maine').getAttribute('visibility'),
      one(host, '.tk-dt-shore').style.visibility
    ]

    at(SAID.swaths + 1.5)

    expect(falling).toStrictEqual(['visible', 'hidden', 'hidden'])
    expect([carried.getAttribute('visibility'), one(host, '.tk-dt-shore').style.visibility]).toStrictEqual([
      'hidden',
      ''
    ])
  })

  test('closes its ring in from larger before the fall', () => {
    const at = drawn()
    const radius = (second: number): number => Number(one(at(second), '.tk-dt-ring').getAttribute('r'))

    const [first, last] = [radius(SAID.swaths - 0.8), radius(SAID.swaths - 0.3)]

    expect([first, last]).toStrictEqual([28.8, 16])
  })
})

describe('the clear parts of slide 6’s globe', () => {
  test('hides the days not yet wound, and the land and grid once clear', () => {
    const at = drawn()
    const hidden = (second: number): number[] => {
      const host = at(second)
      return ['mesh', 'grat', 'land'].map(part => host.querySelectorAll(`.tk-dt-${part}[visibility="hidden"]`).length)
    }

    const seen = [hidden(0), hidden(SAID.swaths - 0.3), hidden(SAID.swaths + 0.7)]

    expect(seen).toStrictEqual([
      [21, 0, 0],
      [0, 0, 0],
      [0, 1, 1]
    ])
  })
})

describe('the column beside slide 6’s map', () => {
  test('sets the key’s word at 320, clear of the 4 beside its largest dot', () => {
    const host = drawn()(SAID.several + 1)

    const word = [...host.querySelectorAll('text')].find(text => text.textContent === 'PASSES')!

    expect(word.getAttribute('x')).toBe('320')
  })
})

describe('the passes slide 6 lays over its map', () => {
  test.for([
    { opacity: '0', title: 'before the first pass', second: SAID.swaths + 1 },
    { opacity: '1', title: 'while a pass lays its swaths', second: SAID.swaths + 1.6 },
    { opacity: '0', title: 'once the last pass is laid', second: SAID.swaths + 3.6 }
  ])('shows the craft at opacity $opacity $title', ({ opacity, second }) => {
    expect(one(drawn()(second), 'g.craft').getAttribute('opacity')).toBe(opacity)
  })

  test('swells each live gauge of the gap as they are said to go uncovered', () => {
    const host = drawn()(SAID.covers + 0.35)

    const swollen = [...host.querySelectorAll('g[transform$="scale(1.600)"] > .tk-dt-gap')]

    expect(swollen).toHaveLength(IN_GAP.filter(gauge => !gauge.retired).length)
  })

  test('closes the capsule onto the gap from a quarter larger', () => {
    const at = drawn()
    const scale = (second: number): string =>
      /scale\(([\d.]+)\)/u.exec(one(at(second), 'rect.tk-dt-capsule').getAttribute('transform')!)![1]!

    expect([scale(SAID.gap - 0.2), scale(SAID.gap + 0.4)]).toStrictEqual(['1.250', '1.000'])
  })
})
