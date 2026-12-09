import { describe, expect, it } from 'vitest'

import * as corrections from '../../../../docs/.vitepress/lib/shared/findings/corrections.ts'

const everyone = corrections.GROUPS.flatMap(group => group.corrections)

describe('the corrections the page lists', () => {
  it('sets out the six groups the page names, in order', () => {
    expect(corrections.GROUPS.map(group => group.name)).toStrictEqual([
      'New Data',
      'Corrections Across Every Gauge',
      'Outside Signals',
      'Gauges That Moved',
      'The River Gauges at Bath',
      'Judging a Result'
    ])
  })

  it('gives every correction a key of its own', () => {
    expect(new Set(everyone.map(each => each.key)).size).toBe(everyone.length)
  })

  it('links each correction that held to the issue carrying it', () => {
    const held = everyone.filter(each => each.verdict === 'held')
    expect(held.length).toBeGreaterThan(0)
    expect(held.filter(each => !each.link?.includes('/issues/'))).toStrictEqual([])
  })

  it('cites Baranes et al. 2026 first wherever a correction at Bath rests on it', () => {
    const bath = corrections.GROUPS.find(group => group.key === 'bath')!.corrections
    const cited = bath.filter(each => each.studies.includes('baranes2026'))
    expect(cited.length).toBeGreaterThan(0)
    expect(cited.filter(each => each.studies[0] !== 'baranes2026')).toStrictEqual([])
  })
})

describe('the verdicts a reader shows', () => {
  it('counts every correction under all and each verdict a reader can pick', () => {
    const counted = corrections.counts()
    expect(counted.all).toBe(everyone.length)
    expect(corrections.VERDICTS.reduce((sum, verdict) => sum + counted[verdict], 0)).toBe(everyone.length)
  })

  it.each(corrections.VERDICTS)('shows %s alone, dropping every group left empty', verdict => {
    const shown = corrections.shownIn(new Set([verdict])).flatMap(group => group.corrections)
    expect(shown.length).toBe(corrections.counts()[verdict])
    expect(shown.every(each => each.verdict === verdict)).toBe(true)
    expect(corrections.shownIn(new Set([verdict])).every(group => group.corrections.length > 0)).toBe(true)
  })

  it('shows the corrections of every verdict picked', () => {
    const shown = corrections.shownIn(new Set<corrections.Verdict>(['failed', 'open'])).flatMap(group => group.corrections)
    expect(shown.length).toBe(corrections.counts().failed + corrections.counts().open)
  })

  it('shows every group whole where no verdict is picked', () => {
    expect(corrections.shownIn(new Set<corrections.Verdict>())).toBe(corrections.GROUPS)
  })

  it('names a study as its citation does, and by its key where the bibliography holds none', () => {
    expect(corrections.citation('baranes2026')).toBe('Baranes et al. 2026')
    expect(corrections.citation('nobody1900')).toBe('nobody1900')
  })
})
