// @vitest-environment happy-dom
import { beforeAll, describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { stopAt } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recording.ts'
import { outgoing } from '../../../../../docs/.vitepress/theme/components/talk/layers.ts'
import { stage } from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { after, holding } from '../../../common/harness/mounting.ts'
import { broken, everyDrawing, framed, staging, test } from '../../../common/presentations/stage.ts'

beforeAll(everyDrawing)

/** A player, a spy on slide 5's builds, and the layer drawing it. */
function watched() {
  const drawn = vi.spyOn(SLIDES[4]!.slide, 'draw')
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => {
    view.dispose()
  })
  return {
    drawn,
    host,
    layerOf: () => host.querySelector(`svg[aria-label="${SLIDES[4]!.slide.name}"]`)?.parentElement,
    place: (seconds: number, playing: boolean) => view.place(stopAt(RECORDING.slides, seconds), seconds, false, playing)
  }
}

describe('the slide a transition leaves', () => {
  const start = RECORDING.slides[5]![0]!

  test('is the layer the playhead has just left, built no second time', () => {
    const { drawn, host, layerOf, place } = watched()
    place(start - 0.1, true)
    const left = layerOf()
    place(start + 0.1, true)
    expect(layerOf()).toBe(left)
    expect(drawn).toHaveBeenCalledOnce()
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(2)
  })

  test('is built hidden after a paint at a slide’s start, ready for a press of Play', async () => {
    const { drawn, layerOf, place } = watched()
    place(start, false)
    expect(layerOf()).toBeUndefined()
    await vi.waitFor(() => {
      expect(layerOf()?.style.visibility).toBe('hidden')
    })
    const held = layerOf()
    place(start, true)
    expect(layerOf()).toBe(held)
    expect(held?.style.visibility).toBe('')
    expect(drawn).toHaveBeenCalledOnce()
  })

  test('is slide 1’s own layer at the change out of it', () => {
    const next = RECORDING.slides[1]![0]!
    const { host, place } = watched()
    const layer = () => host.querySelector(`svg[aria-label="${SLIDES[0]!.slide.name}"]`)?.parentElement
    place(next - 0.1, true)
    const left = layer()
    place(next + 0.1, true)
    expect(layer()).toBe(left)
  })

  test('is let go by a seek past the transition', () => {
    const { host, place } = watched()
    place(start - 0.1, false)
    place(start + 10, false)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
  })
})

describe('the slide queued to be built hidden', () => {
  test('is never built once another slide is entered before it is due', async () => {
    staging()
    const host = framed()
    const slides = outgoing(host)
    slides.ready(5, true)
    const entered = slides.enter(8)
    onTestFinished(() => {
      slides.drop()
      entered.dispose()
    })
    await after(32)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
  })
})

/** A player that has played to two seconds short of slide 6, and the layer built for it. */
function nearing(frames = 12) {
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => {
    view.dispose()
  })
  const start = RECORDING.slides[5]![0]!
  const place = (seconds: number, stepped = false): void =>
    view.place(stopAt(RECORDING.slides, seconds), seconds, stepped, !stepped)
  // Each frame draws one part of the slide, and the whole of it is painted after the last.
  Array.from({ length: frames }, () => place(start - 2))
  const layer = host.querySelector(`svg[aria-label="${SLIDES[5]!.slide.name}"]`)!.parentElement!
  const held = () => [
    layer.style.visibility,
    layer.style.opacity,
    layer.style.willChange,
    layer.style.zIndex,
    layer.getAttribute('inert'),
    layer.getAttribute('aria-hidden')
  ]
  return { held, layer, place, start }
}

describe('slide 6 ahead of the change into it', () => {
  test('is painted under slide 5, too faint to see and closed to a reader', () => {
    expect(nearing().held()).toStrictEqual(['', '0.001', 'transform', '-1', '', 'true'])
  })

  test('stays composited into the change, which takes the layer back at its end', () => {
    const { held, place, start } = nearing()
    place(start + 0.5)
    const during = held()
    place(start + 3)
    expect([during, held()]).toStrictEqual([
      ['', '', 'transform', '2', null, null],
      ['', '', '', '', null, null]
    ])
  })

  test('is drawn whole, to its page number, where the change comes before its last part', () => {
    const { layer, place, start } = nearing(1)
    const numbered = (): boolean => [...layer.querySelectorAll('text')].some(text => text.textContent === '06')
    const before = numbered()
    place(start + 0.5)
    expect([before, numbered()]).toStrictEqual([false, true])
  })

  test.for([
    { at: 0.5, stepped: true, way: 'a step' },
    { at: 3, stepped: false, way: 'play past the change' }
  ])('is left as it was where $way enters it with no change drawn', ({ at, stepped }) => {
    const { held, place, start } = nearing()
    place(start + at, stepped)
    expect(held()).toStrictEqual(['', '', '', '', null, null])
  })
})

describe('slide 1 as the next slide arrives', () => {
  test('holds the frame it showed as the change began', () => {
    const next = RECORDING.slides[1]![0]!
    const { host, place } = watched()
    const marks = () =>
      Array.from(host.querySelectorAll(`svg[aria-label="${SLIDES[0]!.slide.name}"] .tk-quote-mark`), mark =>
        mark.getAttribute('transform')!.replaceAll(/-?[\d.]+(e-\d+)?/gu, value => Number(value).toFixed(3))
      )
    place(next - 1e-6, true)
    const live = marks()
    place(next + 0.001, true)
    expect(marks()).toEqual(live)
  })
})

/** The player part way into the transition into a slide, a half second by default. */
function entering() {
  staging()
  const host = framed()
  const view = stage(host)
  onTestFinished(() => {
    view.dispose()
  })
  return {
    host,

    enter(slide: number, into = 0.5) {
      view.place({ beat: 0, slide }, RECORDING.slides[slide]![0]! + into, false, true)
    }
  }
}

describe('the recorded transitions', () => {
  test('show slide 2 faintly 900 ms after the recording reaches it, as the video does', () => {
    const { enter, host } = entering()
    enter(1, 0.9)
    const incoming = host.querySelector(`svg[aria-label="${SLIDES[1]!.slide.name}"]`)!

    expect(Number(incoming.closest<HTMLElement>('.tk-layer')!.style.opacity)).toBeCloseTo(0.046, 2)
  })

  test('a stage with no width uses the fade until the next chapter', () => {
    const { enter, host } = entering()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    for (const slide of [1, 2, 4, 5, 6, 7, 8, 9]) {
      enter(slide)
      const veil = host.querySelector<SVGSVGElement>('svg.tk-veil')!
      expect(broken(veil)).toStrictEqual([])
      expect(veil.lastElementChild!.childElementCount).toBe(0)
    }
  })

  test('missing SVG boxes leave a clean fade for the coin and the chart', () => {
    const { enter, host } = entering()
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect())
    for (const slide of [5, 9]) {
      enter(slide)
      const veil = host.querySelector<SVGSVGElement>('svg.tk-veil')!
      expect(broken(veil)).toStrictEqual([])
      expect(veil.lastElementChild!.childElementCount).toBe(0)
    }
  })

  test('holding motion removes both the veil and the departing slide on the same beat', async () => {
    const { enter, host } = entering()
    enter(5)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(1)
    await holding()
    enter(5)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(0)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
    expect(host.querySelector<HTMLElement>('.tk-layer')!.style.clipPath).toBe('')
  })
})
