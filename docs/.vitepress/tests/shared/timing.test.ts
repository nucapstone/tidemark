import { describe, expect, it } from 'vitest'

import * as timing from '../../lib/shared/timing.ts'
import { Sheet }   from '../common/sheet/sheet.ts'

const DURATIONS = Object.keys(timing.DURATIONS)

describe('timingCss', () => {
  it('writes the curve, every duration, and every pause onto the root', () => {
    expect(Object.keys(Sheet.read(timing.timingCss()).declaredFor())).toStrictEqual([
      '--tm-glide',
      ...DURATIONS.map(name => `--tm-time-${name}`),
      ...Object.keys(timing.PAUSES).map(name => `--tm-pause-${name}`)
    ])
  })

  it('takes every duration but no pause to a millisecond for a reader who asks for less motion', () => {
    expect(timing.timingCss()).toContain(
      `@media (prefers-reduced-motion: reduce) {\n  :root {\n${
        DURATIONS.map(name => `    --tm-time-${name}: 1ms;`).join('\n')
      }\n  }\n}\n`
    )
  })
})

describe('the curves a motion eases along', () => {
  it.each([
    { curve: timing.easeOut, named: 'easeOut', through: [-1, 0, 0.5, 1, 2], want: [0, 0, 0.9375, 1, 1] },
    { curve: timing.smoothstep, named: 'smoothstep', through: [-1, 0, 0.25, 0.5, 1, 2], want: [0, 0, 0.15625, 0.5, 1, 1] }
  ])('runs $named from rest to its end, holding at either end', ({ curve, through, want }) => {
    expect(through.map(curve)).toStrictEqual(want)
  })
})
