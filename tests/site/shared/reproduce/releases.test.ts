import { describe, expect, it, vi } from 'vitest'

import * as releases from '../../../../docs/.vitepress/lib/shared/reproduce/releases.ts'

/**
 * Release 1.3.0 as a replay reads it, at `bytes` bytes and published at
 * `published`.
 */
const release = (bytes = 5.3e9, published = '2026-11-14T21:38:44Z') => ({ bytes, published, tag: '1.3.0' })

describe('the download a replay takes', () => {
  it.each([
    { bytes: 5.3e9,     size: '5.3 GB', words: 'About 5.3 GB' },
    { bytes: 5_349e6,   size: '5.3 GB', words: 'About 5.3 GB' },
    { bytes: 12e9,      size: '12 GB',  words: 'About 12 GB' },
    { bytes: 0.95e9,    size: '1 GB',   words: 'About 1 GB' }
  ])('reads $bytes bytes as $size, or $words', ({ bytes, size, words }) => {
    expect([releases.sizeOf(release(bytes)), releases.downloadOf(release(bytes))])
      .toStrictEqual([size, words])
  })
})

describe('the day a release was published', () => {
  it.each([
    { day: 'Nov 14', published: '2026-11-14T21:38:44Z' },
    { day: 'Oct 24', published: '2026-10-24T05:40:41Z' },
    { day: 'Jan 1',  published: '2027-01-01T00:00:00Z' }
  ])('reads $published as $day, the day in UTC', ({ day, published }) => {
    expect(releases.dayOf(release(undefined, published))).toBe(day)
  })

  it('sets the day in UTC whatever zone the machine runs in', async () => {
    const format = vi.spyOn(Intl, 'DateTimeFormat')
    vi.resetModules()
    const fresh = await import('../../../../docs/.vitepress/lib/shared/reproduce/releases.ts')
    expect([fresh.dayOf(release(undefined, '2027-01-01T00:00:00Z')), format.mock.calls]).toStrictEqual([
      'Jan 1',
      [['en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }]]
    ])
  })
})
