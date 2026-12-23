// @vitest-environment happy-dom
import { describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stopAt } from '../../../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { stage } from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { framed, staging, test } from '../../../common/presentations/stage.ts'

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

  test('is built afresh at the change out of slide 1', () => {
    const next = RECORDING.slides[1]![0]!
    const { host, place } = watched()
    const layer = () => host.querySelector(`svg[aria-label="${SLIDES[0]!.slide.name}"]`)?.parentElement
    place(next - 0.1, true)
    const left = layer()
    place(next + 0.1, true)
    expect(layer()).not.toBe(left)
  })

  test('is let go by a seek past the transition', () => {
    const { host, place } = watched()
    place(start - 0.1, false)
    place(start + 10, false)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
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
