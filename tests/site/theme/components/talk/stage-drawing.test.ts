// @vitest-environment happy-dom
import { beforeEach, describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { stopAt } from '../../../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { firstBeatAt } from '../../../../../docs/.vitepress/theme/components/talk/layers.ts'
import { stage } from '../../../../../docs/.vitepress/theme/components/talk/stage-drawing.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import * as loop from '../../../../../docs/classroom/presentations/beats/loop.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { broken, framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * Places the figure at a moment in the audio master, with the same geometry
 * the step-through’s tests give the stage.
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

    seek(seconds: number, playing = false) {
      view.place(stopAt(RECORDING.slides, seconds), seconds, false, playing)
      return host.querySelector<SVGSVGElement>('svg.tk-slide')!
    }
  }
}

/**
 * Places a player at each moment of `moments` in turn, then reads how long the
 * eased parts have run and which parts of the second slide have begun.
 */
function shown(...moments: (readonly [seconds: number, playing: boolean])[]) {
  const easing = {
    cancel: vi.fn<() => void>(),
    currentTime: 0,
    pause: vi.fn<() => void>(),
    transitionProperty: 'opacity'
  }
  vi.spyOn(Element.prototype, 'getAnimations').mockReturnValue([easing as unknown as Animation])
  const { host } = player()
  const view = stage(host)
  onTestFinished(() => {
    view.dispose()
  })
  for (const [seconds, playing] of moments) view.place(stopAt(RECORDING.slides, seconds), seconds, false, playing)
  // A transition under way draws the slide before over this one.
  const slide = host.querySelector(`svg[aria-label="${SLIDES[1]!.slide.name}"]`)!
  const parts = [...slide.querySelectorAll('[data-at="0"]')]
  return { on: parts.filter(part => part.classList.contains('on')).length, ran: easing.currentTime }
}

/**
 * Whether a part is drawn, its own opacity above none and nothing over it hidden.
 */
function shows(part: Element): boolean {
  return Number(part.getAttribute('opacity')) > 0 && !part.closest('[style*="visibility: hidden"]')
}

/** The parts a transition lands on a slide, by its index, each with how it stands at rest. */
const CARRIED = [
  {
    count: 3,
    name: 'slide 5’s ruled lines',
    parts: 'path.tk-fb-rule-book',
    rest: { dashes: '1.0000 2', opacity: '1', transform: null },
    slide: 4
  },
  {
    count: 13,
    name: 'slide 9’s marks',
    parts: 'g:has(> g > .tk-tg-touch)[transform^="translate(0 "]',
    rest: { dashes: '', opacity: '1.0', transform: 'translate(0 0.0)' },
    slide: 8
  },
  {
    count: 1,
    name: 'slide 12’s bar',
    parts: 'path[fill*="mixed"]',
    rest: { dashes: '', opacity: '1.00', transform: null },
    slide: 11
  }
]

describe('the parts a transition lands', () => {
  test.for(CARRIED)('stand whole from its last frame: $name', ({ count, parts, rest, slide }) => {
    const { host, seek } = player()
    const drawn = (seconds: number) => {
      seek(seconds, true)
      // A transition under way also draws the slide before, so the slide is found by name.
      const carried = [...host.querySelector(`svg[aria-label="${SLIDES[slide]!.slide.name}"]`)!.querySelectorAll(parts)]
      return carried.filter(shows).map(part => ({
        dashes: (part as SVGElement).style.strokeDasharray,
        opacity: part.getAttribute('opacity'),
        transform: part.getAttribute('transform')
      }))
    }
    const ends = RECORDING.slides[slide]![0]! + GAPS[slide - 1]!.duration / 1000
    const whole = Array.from({ length: count }, () => rest)

    expect(drawn(ends - 0.05)).toStrictEqual([])
    expect(drawn(ends + 0.001)).toStrictEqual(whole)
    expect(drawn(firstBeatAt(slide) + 0.001)).toStrictEqual(whole)
    expect(drawn(ends - 0.05)).toStrictEqual([])
  })

  test('draw slide 5’s ruled lines in again once the change lifts off them', () => {
    const { host, seek } = player()
    const top = (seconds: number) => {
      seek(seconds, true)
      return Number(host.querySelector<SVGElement>('path.tk-fb-rule-book')!.style.strokeDasharray.split(' ')[0])
    }
    const ends = RECORDING.slides[4]![0]! + GAPS[3]!.duration / 1000

    expect(top(ends + 0.58)).toBe(1)
    expect(top(ends + 0.8)).toBeCloseTo(0.852, 2)
  })
})

describe('seeking across beats', () => {
  test('clears the Maine ground track on rewind and redraws it on the next pass', () => {
    const { seek } = player()
    const beats = RECORDING.slides[3]!
    const maine = beats[4]! + 5
    const globe = seek(maine)
    const trail = globe.querySelector('.tk-track')!
    const path = trail.getAttribute('d')
    expect(path).toContain('L')
    // The first orbit is on the globe until it fades ahead of the turn to Bass Strait.
    seek(beats[1]! - 1)
    expect(trail.getAttribute('d')).toBe('M0 0')
    expect(globe.querySelector('.tk-orbit-front')!.getAttribute('d')).toContain('L')
    seek(maine)
    expect(trail.getAttribute('d')).toBe(path)
  })
})

describe('the recorded figures', () => {
  test('keeps slide 11’s moving point finite when a seek rewinds past its entrance', () => {
    const { seek } = player()
    const start = RECORDING.slides[10]![0]!
    expect(broken(seek(RECORDING.slides[10]!.at(-1)!))).toStrictEqual([])
    expect(broken(seek(start))).toStrictEqual([])
  })

  test('restores the frame on a backward seek within the same beat', () => {
    const { seek } = player()
    const [start] = RECORDING.slides[11]!
    const first = seek(start! + 4).innerHTML
    expect(seek(start! + 8).innerHTML).not.toBe(first)
    expect(seek(start! + 4).innerHTML).toBe(first)
  })

  test('a seek from the outro into the last incoming transition replaces both layers, in either direction', () => {
    const { host, seek } = player()
    const closing = RECORDING.slides.at(-1)![0]!
    seek(RECORDING.duration - 1)
    expect(host.querySelector('[data-cue="closing"]')).not.toBeNull()
    seek(closing + 1)
    expect(host.querySelector('[data-cue="closing"]')).toBeNull()
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(1)
    seek(RECORDING.duration - 1)
    expect(host.querySelectorAll('.tk-veil')).toHaveLength(0)
    expect(host.querySelectorAll('.tk-layer')).toHaveLength(1)
  })
})

describe('the recorded cues', () => {
  test('sets the speaker’s corner under the closing’s water, and puts it back on a seek away', () => {
    const { host, seek } = player()
    const corner = new Corner(host, true)
    onTestFinished(() => {
      corner.dispose()
    })
    const rings = host.querySelector<HTMLCanvasElement>('.tk-rings')!
    seek(RECORDING.duration - 1)
    expect((corner.svg.nextElementSibling as HTMLElement).dataset.water).toBeDefined()
    expect(rings.style.visibility).toBe('hidden')
    seek(RECORDING.slides.at(-1)![0]! + 1)
    expect(corner.svg.parentElement).toBe(host)
    expect(rings.style.visibility).toBe('')
  })

  test('draws the opening cue while playing slide 1 and clears it once past its duration', () => {
    staging()
    const host = framed()
    const view = stage(host)
    onTestFinished(() => {
      view.dispose()
    })
    view.place({ beat: 0, slide: 0 }, 0, false, false)
    const initial = host.querySelector('svg.tk-slide')!.childElementCount
    view.place({ beat: 0, slide: 0 }, 1.2, false, true)
    expect(host.querySelector('svg.tk-slide')!.childElementCount).toBe(initial + 1)
    view.place({ beat: 0, slide: 0 }, 6, false, true)
    expect(host.querySelector('svg.tk-slide')!.childElementCount).toBe(initial)
  })
})

/** A player, a spy on slide 5's builds, and the layer drawing it. */
function watched() {
  const drawn = vi.spyOn(SLIDES[4]!.slide, 'draw')
  const { host } = player()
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

  test.for([1, 8])('is built afresh at the change out of slide %i', number => {
    const next = RECORDING.slides[number]![0]!
    const { host, place } = watched()
    const layer = () => host.querySelector(`svg[aria-label="${SLIDES[number - 1]!.slide.name}"]`)?.parentElement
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

describe('the first beat of a recorded slide', () => {
  // The second slide follows a transition, and is given a part that arrives on its first beat.
  const [start] = RECORDING.slides[1]!
  const begins = Math.max(RECORDING.voices![1]![0]!, start! + GAPS[0]!.duration / 1000)
  const drawn = SLIDES[1]!.slide.draw

  beforeEach(() => {
    vi.spyOn(SLIDES[1]!.slide, 'draw').mockImplementation(sc => {
      drawn(sc)
      sc.at(0, sc.g())
    })
  })

  test('holds its first frame until the transition into it has ended', () => {
    expect(shown([begins - 0.2, true]).on).toBe(0)
  })

  test('plays its first beat from the moment the transition ends', () => {
    const { on, ran } = shown([begins - 0.2, true], [begins + 0.25, true])
    expect(on).toBeGreaterThan(0)
    expect(ran).toBeCloseTo(250)
  })

  test.for([
    ['a seek', [[begins + 0.25, false]]],
    [
      'a pause and resume',
      [
        [begins + 0.1, true],
        [begins + 0.25, false],
        [begins + 0.25, true]
      ]
    ],
    [
      'a seek back',
      [
        [begins + 3, true],
        [begins + 0.25, false]
      ]
    ]
  ] as const)('draws after %s the frame that playing to the moment draws', ([, moments]) => {
    const [seek, played] = [shown(...moments), shown([begins - 0.2, true], [begins + 0.25, true])]
    expect(seek).toStrictEqual(played)
  })

  test('shows the slide whole to a reader who asks for reduced motion', () => {
    vi.spyOn(loop, 'paused').mockReturnValue(true)
    expect(shown([begins - 0.2, true]).on).toBeGreaterThan(0)
  })
})
