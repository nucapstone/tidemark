import { describe, expect, it } from 'vitest'

import { passesAt }          from '../../lib/shared/recorder.ts'
import { BEADS, frameAt, readings } from '../../lib/shared/strip.ts'
import { fmt }               from '../../lib/shared/svg.ts'
import { painting }          from '../../theme/components/marquee.ts'

/** One mark on the plate, which records whatever is written onto it. */
class Mark {
  public readonly written: Record<string, string> = {}

  public setAttribute(name: string, value: string): void {
    this.written[name] = value
  }
}

/** A plate holding one mark per class the painter reaches for. */
function plate(): { face: Element, marks: Record<string, Mark[]> } {
  const names = [
    'tm-above', 'tm-above-at', 'tm-bead', 'tm-beam', 'tm-below', 'tm-below-at', 'tm-body',
    'tm-chain', 'tm-cone', 'tm-d', 'tm-edge', 'tm-fade', 'tm-h', 'tm-halo', 'tm-leg',
    'tm-lit', 'tm-pin', 'tm-shade', 'tm-sky', 'tm-trace', 'tm-track', 'tm-wedge'
  ]
  const marks = Object.fromEntries(names.map(name => [
    name,
    Array.from({ length: passesAt().length * (name === 'tm-bead' ? BEADS : 1) }, () => new Mark())
  ])) as Record<string, Mark[]>

  const face = {
    querySelector    : (mark: string) => marks[mark.slice(1)]?.[0] ?? null,
    querySelectorAll : (mark: string) => marks[mark.slice(1)] ?? []
  } as unknown as Element

  return { face, marks }
}

describe('painting the strip', () => {
  it('writes the surface, the sky it is clipped against, and the body beneath it', () => {
    const { face, marks } = plate()
    painting(face)(frameAt(readings(), 1, 0))
    for (const name of ['tm-trace', 'tm-sky', 'tm-body']) {
      expect(marks[name]![0]!.written.d).toMatch(/^M-8 /u)
    }
  })

  it('stands the track where the pass has reached and shows the beam with it', () => {
    const { face, marks } = plate()
    const frame = frameAt(readings(), 1, 0)
    painting(face)(frame)
    expect(marks['tm-track']![0]!.written.d).toBe(frame.track)
    for (const name of ['tm-beam', 'tm-lit']) {
      expect(marks[name]![0]!.written.opacity).toBe(fmt(frame.shown))
    }
  })

  // The cone stands as long as the distance the gauge last read, so its wash has to end
  // where it does rather than at a height fixed when the plate was drawn.
  it('carries the cone its length and moves the wash that fades it with it', () => {
    const { face, marks } = plate()
    const frame = frameAt(readings(), 1, 0)
    painting(face)(frame)
    expect(marks['tm-cone']![0]!.written.d).toBe(frame.cone)
    expect(marks['tm-fade']![0]!.written.y2).toBe(fmt(frame.coneTo))
  })

  it('carries every pass its reading, its band, and the level it is holding', () => {
    const { face, marks } = plate()
    const frame = frameAt(readings(), 1, 0)
    painting(face)(frame)
    expect(marks['tm-pin']!.map(mark => mark.written.cy))
      .toStrictEqual(frame.pins.map(pin => fmt(pin.y)))
    for (const name of ['tm-leg', 'tm-shade']) {
      expect(marks[name]!.every(mark => mark.written.d!.startsWith('M'))).toBe(true)
    }
    expect(marks['tm-bead']!.every(mark => mark.written.r !== undefined)).toBe(true)
  })
})
