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
