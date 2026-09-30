import { describe, expect, it } from 'vitest'

import { ICONED, LANED, LIGHTS }               from '../../../../lib/shared/gauges/lanes/icons.ts'
import { NAMED, STEPS, WHERE, pieces, spoken } from '../../../../lib/shared/gauges/lanes/steps.ts'

describe('the steps the fetch can take', () => {
  it('reads each step in one line or two', () => {
    const counts = new Set(Object.values(STEPS).map(step => step.lines.length))
    expect([...counts].toSorted()).toStrictEqual([1, 2])
  })

  it('asks every question in the lane where the fetch decides', () => {
    expect(new Set(Object.values(STEPS).filter(step => step.kind === 'ask').map(step => step.where)))
      .toStrictEqual(new Set(['fetch']))
  })

  it('names every lane its head reads', () => {
    expect(WHERE.map(where => NAMED[where])).toStrictEqual(['On disk', 'The fetch decides', 'At the ERDDAP'])
  })
})

describe('a step’s words', () => {
  it('split into their prose and their code, the code without its backticks', () => {
    expect(pieces('Run with `--refresh`?')).toStrictEqual([
      { code: false, text: 'Run with ' },
      { code: true, text: '--refresh' },
      { code: false, text: '?' }
    ])
  })

  it('read as one sentence with the backticks left out', () => {
    expect([spoken('refresh'), spoken('look')]).toStrictEqual([
      'Run with --refresh?',
      'Look at the files saved for this gauge'
    ])
  })
})

describe('the icons the lanes draw', () => {
  it('draw every icon a step names', () => {
    expect(Object.values(STEPS).every(step => ICONED[step.icon].length > 0)).toBe(true)
  })

  it('head each lane with the icon of its own steps', () => {
    expect([LANED.fetch, LANED.erddap]).toStrictEqual([ICONED.ask, ICONED.server])
  })

  it('stack a server as two units, each with a light', () => {
    expect([ICONED.server.match(/M-3\.9/gu)?.length, LIGHTS.match(/M/gu)?.length]).toStrictEqual([2, 2])
  })
})
