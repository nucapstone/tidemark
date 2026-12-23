// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { CANVAS, Printing, type Voice } from '../../../../../docs/classroom/presentations/corner/rings.ts'
import { holding, test } from '../../../common/harness/mounting.ts'
import { voiced } from '../../../common/presentations/audio.ts'
import { BLUE, canvases } from '../../../common/presentations/stage.ts'

/**
 * A canvas the rings are drawn on, standing `width` wide on the page.
 */
function drawnOn(width: number = CANVAS.width): HTMLCanvasElement {
  canvases()
  const canvas = document.createElement('canvas')
  document.body.append(canvas)
  Object.defineProperty(canvas, 'clientWidth', { value: width })
  Object.defineProperty(canvas, 'clientHeight', { value: (width * CANVAS.height) / CANVAS.width })
  return canvas
}

/**
 * Rings tinted the stage's blue.
 */
function printing(): Printing {
  const rings = new Printing()
  rings.tint(BLUE)
  return rings
}

/**
 * The rings printed from `levels`, one a frame sixty a second, drawn on
 * `canvas`, beside how many rings the last frame filled.
 */
function spoken(rings: Printing, canvas: HTMLCanvasElement, levels: readonly number[], voice = voiced()): number {
  const fill = vi.spyOn(canvas.getContext('2d')!, 'fill')
  levels.forEach((level, frame) => {
    fill.mockClear()
    voice.level = level
    rings.draw(canvas, (1000 * frame) / 60, voice, { alpha: 1, size: 1 })
  })
  return fill.mock.calls.length
}

describe('the rings the voice prints', () => {
  test('prints a ring on each syllable’s onset, the rings traveling out until they fade', () => {
    const canvas = drawnOn()
    const rings = printing()
    rings.fit(canvas)
    const said = [0.1, 0.1, 0.7, 0.7, 0.7, 0.7, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.7, 0.7, 0.7]
    const two = spoken(rings, canvas, said)
    const none = spoken(
      rings,
      canvas,
      Array.from({ length: 200 }, () => 0)
    )
    expect([two, none]).toStrictEqual([2, 0])
  })

  test('takes no syllable from a voice that only hums along', () => {
    expect(
      spoken(
        printing(),
        drawnOn(),
        Array.from({ length: 30 }, () => 0.5)
      )
    ).toBe(0)
  })

  test('takes no syllable from the voice while the site’s drawings hold', async () => {
    await holding()
    expect(spoken(printing(), drawnOn(), [0.1, 0.1, 0.7, 0.7])).toBe(0)
  })

  test('sizes the canvas’s pixels to the box it stands in at the screen’s density', () => {
    const canvas = drawnOn(160)
    vi.stubGlobal('devicePixelRatio', 2)
    new Printing().fit(canvas)
    expect([canvas.width, canvas.height]).toStrictEqual([320, 300])
  })

  test('keeps its colors where the blue cannot be read, and draws on no canvas without a context', () => {
    const rings = new Printing()
    rings.tint('not a color')
    const bare = document.createElement('canvas')
    vi.spyOn(bare, 'getContext').mockReturnValue(null)
    expect(() => {
      rings.draw(bare, 0, voiced(0.7), { alpha: 1, size: 1 })
    }).not.toThrow()
  })
})

/**
 * The two edges of the first wave at the time given, in stage units about
 * the portrait. Keep the voice silent while its last wave travels.
 */
function wave(bright: number, level: number, now: number) {
  const canvas = drawnOn()
  const rings = printing()
  const ctx = canvas.getContext('2d')!
  const move = vi.spyOn(ctx, 'moveTo')
  const line = vi.spyOn(ctx, 'lineTo')
  const voice = voiced()
  const shown = { alpha: 1, size: 1 }
  voice.bright = bright
  rings.draw(canvas, 0, voice, shown)
  voice.level = level
  rings.draw(canvas, 20, voice, shown)
  rings.draw(canvas, 20 + now, null, shown)
  const points = [...move.mock.calls, ...line.mock.calls]
  const outer = points[14]!
  const inner = points[43]!
  return {
    angle: Math.atan2(outer[1], outer[0]),
    inner: Math.hypot(...inner),
    outer: Math.hypot(...outer),
    points
  }
}

describe('the waves on the portrait rim', () => {
  test('opens a tapered arc at the top left for a low tone and toward the right for a bright one', () => {
    const low = wave(0, 0.9, 1)
    const high = wave(1, 0.9, 1)
    expect(low.points).toHaveLength(58)
    expect(low.inner).toBeCloseTo(77.5, 0)
    expect(low.angle).toBeLessThan(-Math.PI / 2)
    expect(high.angle).toBeGreaterThan(-Math.PI / 2)
  })

  test('prints a thicker wave that travels farther for a louder syllable', () => {
    const soft = wave(0.5, 0.25, 150)
    const loud = wave(0.5, 0.9, 150)
    expect(loud.outer - loud.inner).toBeGreaterThan(soft.outer - soft.inner)
    expect(wave(0.5, 0.9, 450).outer).toBeGreaterThan(loud.outer)
  })

  test('fans equal tones apart and lets both waves fade after the voice falls silent', () => {
    const rings = printing()
    const canvas = drawnOn()
    const ctx = canvas.getContext('2d')!
    const line = vi.spyOn(ctx, 'lineTo')
    const fill = vi.spyOn(ctx, 'fill')
    const shown = { alpha: 1, size: 1 }
    for (const at of [0, 180]) {
      rings.draw(canvas, at, voiced(0), shown)
      rings.draw(canvas, at + 20, voiced(0.9), shown)
    }
    line.mockClear()
    rings.draw(canvas, 240, null, shown)
    const angles = [13, 70].map(i => {
      const [x, y] = line.mock.calls[i]!
      return (Math.atan2(y, x) * 180) / Math.PI
    })
    expect(Math.abs(angles[0]! - angles[1]!)).toBeCloseTo(26)
    fill.mockClear()
    rings.draw(canvas, 2100, null, shown)
    expect(fill).not.toHaveBeenCalled()
  })

  test('forgets waves and the previous onset when a reader seeks', () => {
    const rings = printing()
    const canvas = drawnOn()
    const first = spoken(rings, canvas, [0, 0.8, 0.8])
    rings.reset()
    const reset = spoken(rings, canvas, [0.8, 0.8, 0.8])
    const again = spoken(rings, canvas, [0, 0.8, 0.8])
    expect([first, reset, again]).toStrictEqual([1, 0, 1])
  })
})

/**
 * A voice off a recording that says a syllable every quarter second.
 */
function recording(ready = true): Voice {
  return {
    bright: 0.5,
    every: 1 / 60,
    level: 0,
    pitch: 0.5,
    ready,
    spans: [{ from: 0, shown: 0, to: 9 }],
    read(at = 0) {
      this.level = at % 0.25 < 0.1 ? 0.7 : 0.1
      this.bright = 0.2 + 0.4 * (at % 1)
    }
  }
}

/**
 * A take of syllables two seconds apart, the first half a second in, each 50 ms
 * long at its own level and brightness.
 */
function take(syllables: readonly (readonly [level: number, bright: number])[], shown = 0): Voice {
  return {
    bright: 0.5,
    every: 1 / 60,
    level: 0,
    pitch: 0.5,
    ready: true,
    spans: [{ from: 0, shown: shown, to: 2 * syllables.length }],
    read(at = 0) {
      const [level, bright] = syllables[Math.floor(at / 2)] ?? [0, 0.5]
      this.level = at % 2 >= 0.5 && at % 2 < 0.55 ? level : 0
      this.bright = bright
    }
  }
}

/**
 * The thickness of a syllable at level 0.5 in a take whose other one is at
 * level `rest`.
 */
function thickBeside(rest: number): number {
  const voice = take([
    [0.5, 0.5],
    [rest, 0.5]
  ])
  return syllable(voice, 0).thick
}

/**
 * The angle in degrees and the thickness of the wave a recording shows 200 ms
 * after the onset of syllable `index`.
 */
function syllable(voice: Voice, index: number) {
  const canvas = drawnOn()
  const ctx = canvas.getContext('2d')!
  const move = vi.spyOn(ctx, 'moveTo')
  const line = vi.spyOn(ctx, 'lineTo')
  printing().draw(canvas, 1000 * (2 * index + 0.7), voice, { alpha: 1, size: 1 })
  const points = [...move.mock.calls, ...line.mock.calls]
  const [outer, inner] = [points[14]!, points[43]!]
  return {
    angle: Math.round((Math.atan2(outer[1], outer[0]) * 180) / Math.PI),
    thick: Math.hypot(...outer) - Math.hypot(...inner)
  }
}

/**
 * The corners of the rings standing at the last of `seconds`, a frame drawn at
 * each of them in turn.
 */
function printedAt(seconds: readonly number[], voice = recording()): number[][] {
  const canvas = drawnOn()
  const rings = printing()
  rings.fit(canvas)
  const line = vi.spyOn(canvas.getContext('2d')!, 'lineTo')
  for (const second of seconds) {
    line.mockClear()
    rings.draw(canvas, 1000 * second, voice, { alpha: 1, size: 1 })
  }
  return line.mock.calls.map(call => call.map(value => Math.round(value * 1000)))
}

/** The moments of a recording played through to `end`, `rate` frames a second. */
function played(end: number, rate: number): number[] {
  return Array.from({ length: Math.round(end * rate) + 1 }, (_, frame) => (frame * end) / Math.round(end * rate))
}

describe('the rings of a recording', () => {
  test.for([
    { seconds: played(6, 25), title: 'played at 25 frames a second' },
    { seconds: played(6, 144), title: 'played at 144 frames a second' },
    { seconds: [6], title: 'opened on that moment' },
    { seconds: [...played(9, 60), 6], title: 'sought back to' },
    { seconds: [1, 6], title: 'jumped ahead to' }
  ])('stand the same when $title as when played at 60', ({ seconds }) => {
    const steady = printedAt(played(6, 60))
    expect(steady.length).toBeGreaterThan(0)
    expect(printedAt(seconds)).toStrictEqual(steady)
  })

  test('wait for the recording to be measured', () => {
    expect(printedAt(played(2, 60), recording(false))).toStrictEqual([])
  })

  test('set each syllable on the rim by its tone’s rank among its take’s', () => {
    const voice = take([
      [0.7, 0.6],
      [0.7, 0.62],
      [0.7, 0.64]
    ])
    expect([0, 1, 2].map(index => syllable(voice, index).angle)).toStrictEqual([-128, -75, -22])
  })

  test('print a syllable thicker where the rest of its take is quieter', () => {
    expect(thickBeside(0.3)).toBeGreaterThan(thickBeside(0.9) + 1)
  })

  test.for([
    { fills: 0, seconds: 0.6 },
    { fills: 1, seconds: 0.7 }
  ])('fill $fills waves at $seconds s of a take showing from 0.65 s', ({ fills, seconds }) => {
    const canvas = drawnOn()
    const fill = vi.spyOn(canvas.getContext('2d')!, 'fill')
    printing().draw(canvas, 1000 * seconds, take([[0.7, 0.5]], 0.65), { alpha: 1, size: 1 })
    expect(fill).toHaveBeenCalledTimes(fills)
  })
})
