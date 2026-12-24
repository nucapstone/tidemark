// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { CANVAS, Printing, type Recorded } from '../../../../../docs/classroom/presentations/corner/rings.ts'
import { printed } from '../../../../../docs/classroom/presentations/corner/waves.ts'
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
 * A recording of one wave a take, each take showing from `shown` and its wave
 * born at `born` seconds.
 */
function recording(...takes: (readonly [shown: number, born: number])[]): Recorded {
  return {
    takes: takes.map(([shown, born]) => ({ shown, waves: [printed([born, 270, 40, 6, 150, 1, 5, 0.6, 9999])] }))
  }
}

/**
 * The corners of the rings standing at the last of `seconds`, a frame drawn at
 * each of them in turn.
 */
function printedAt(seconds: readonly number[], voice = recording([0, 1.5])): number[][] {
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
    { seconds: played(2, 25), title: 'played at 25 frames a second' },
    { seconds: played(2, 144), title: 'played at 144 frames a second' },
    { seconds: [2], title: 'opened on that moment' },
    { seconds: [...played(3, 60), 2], title: 'sought back to' },
    { seconds: [1, 2], title: 'jumped ahead to' }
  ])('stand the same when $title as when played at 60', ({ seconds }) => {
    const steady = printedAt(played(2, 60))
    expect(steady.length).toBeGreaterThan(0)
    expect(printedAt(seconds)).toStrictEqual(steady)
  })

  test.for([
    { fills: 1, seconds: 1.2, title: 'the first take’s wave' },
    { fills: 0, seconds: 1.55, title: 'nothing once the next take shows' },
    { fills: 1, seconds: 1.8, title: 'the next take’s wave' }
  ])('fill $title at $seconds s', ({ fills, seconds }) => {
    const canvas = drawnOn()
    const fill = vi.spyOn(canvas.getContext('2d')!, 'fill')
    printing().draw(canvas, 1000 * seconds, recording([0, 1], [1.5, 1.6]), { alpha: 1, size: 1 })
    expect(fill).toHaveBeenCalledTimes(fills)
  })

  test('read a row’s level at each tenth of a second from its digits', () => {
    const { level } = printed([0, 270, 40, 6, 150, 1, 5, 0.6, 9009])
    expect([level[0], level[7], level[14]]).toStrictEqual([1, 0, 1])
  })
})
