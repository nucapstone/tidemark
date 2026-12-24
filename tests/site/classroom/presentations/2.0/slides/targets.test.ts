// @vitest-environment happy-dom
import { describe, expect, onTestFinished, test, vi } from 'vitest'

import { RECORDING as TALK } from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { coast, feathered } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-coast.ts'
import { ripple, swell } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-motion.ts'
import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/targets-said.ts'
import { TARGETS_SLIDE } from '../../../../../../docs/classroom/presentations/2.0/slides/targets.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { staged } from '../../../../common/presentations/stage.ts'

describe('slide 9 while held', () => {
  test.each([0, 1, 2, 3, 4])('writes nothing as beat %i draws the same moment again', beat => {
    const scene = staged(TARGETS_SLIDE)
    scene.go(beat, true, 60_000)
    scene.frame(60_000)
    const watch = new MutationObserver(() => {})
    watch.observe(scene.svg, { attributes: true, characterData: true, childList: true, subtree: true })
    scene.frame(60_000)
    const written = watch.takeRecords().map(({ attributeName, target }) => {
      const part = target as Element
      return `${part.tagName} ${part.getAttribute('class')} in ${part.parentElement?.getAttribute('class')} ${attributeName}`
    })
    expect([...new Set(written)]).toEqual([])
  })

  test('lights one figure and its two lines alone on the last beat', () => {
    const scene = staged(TARGETS_SLIDE)
    scene.go(4, true, 60_000)
    scene.frame(60_000)
    const lit = (selector: string) =>
      [...scene.svg.querySelectorAll(selector)].filter(part => Number(part.getAttribute('opacity')) > 0)

    expect([lit('.tk-fig-m').length, lit('.tk-lede').length]).toEqual([1, 2])
  })
})

describe('slide 9’s coast window', () => {
  test('lands the shadow alone on the canvas, its shape drawn one width off', () => {
    const pen = {
      fill: vi.fn<() => void>(),
      rect: vi.fn<(...box: number[]) => void>(),
      setTransform: vi.fn<(...matrix: number[]) => void>(),
      shadowBlur: 0,
      shadowOffsetX: 0
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==')
    expect(feathered()).toBe('data:image/png;base64,AA==')
    expect([pen.shadowBlur, pen.shadowOffsetX, pen.setTransform.mock.calls[0]]).toEqual([
      6,
      185,
      [0.25, 0, 0, 0.25, -394, -92.75]
    ])
  })

  test('gives no image where there is no canvas context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(feathered()).toBeUndefined()
  })
})

describe('slide 9’s shore', () => {
  test('is masked by the still image, with no blur to run', () => {
    const still = 'data:image/png;base64,AA=='
    const pen = { fill: () => {}, rect: () => {}, setTransform: () => {} }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(still)
    const scene = new Scene(document.createElement('div'), {
      beats: ['Only'],
      cls: 'tk-shore',
      name: 'Shore',
      draw: sc => {
        coast(sc)
      }
    })
    onTestFinished(() => {
      scene.dispose()
    })
    const mask = scene.svg.querySelector('mask')!

    expect([mask.querySelector('image')?.getAttribute('href'), mask.querySelector('[filter]')]).toStrictEqual([
      still,
      null
    ])
  })
})

describe('slide 9’s ring', () => {
  test.each([
    [-0.1, '7.2', '0.00', '1.6'],
    [0.225, '16.7', '0.60', '3.7'],
    [0.45, '23.4', '0.80', '5.2'],
    [0.675, '27.4', '0.20', '6.1'],
    [0.9, '28.8', '0.00', '6.4']
  ])('stands %f s in at radius %s, opacity %s, and stroke %s', (seconds, r, opacity, stroke) => {
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    ripple(ring, seconds)

    expect(ring.getAttribute('r')).toBe(r)
    expect(ring.getAttribute('opacity')).toBe(opacity)
    expect(ring.style.strokeWidth).toBe(`${stroke}px`)
  })
})

describe('slide 9’s swell', () => {
  test.each([
    [0, 0],
    [0.25, 0.5],
    [0.375, 0.875],
    [0.5, 1],
    [0.75, 0.5],
    [1, 0]
  ])('stands %f of the way through its length %f out', (share, out) => {
    expect(swell(share)).toBeCloseTo(out, 6)
  })
})

describe('slide 9’s recording', () => {
  test('spans each beat exactly as long as the talk does, then the slide’s rest', () => {
    const voice = TALK.voices![8]!
    const from = voice[0]!
    const to = voice[1]!
    const opens = [from, ...TALK.slides[8]!.slice(1)]

    expect(RECORDING.starts).toStrictEqual(opens.map(at => Number((at - from).toFixed(2))))
    expect(RECORDING.total).toBeCloseTo(to - from + 0.9, 2)
  })
})
