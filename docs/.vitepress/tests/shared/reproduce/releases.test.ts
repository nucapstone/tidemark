import { describe, expect, it } from 'vitest'

import { downloadOf } from '../../../lib/shared/reproduce/releases.ts'

describe('the download a replay takes', () => {
  it.each([
    { bytes: 5.3e9,     words: 'About 5.3 GB' },
    { bytes: 5_349e6,   words: 'About 5.3 GB' },
    { bytes: 12e9,      words: 'About 12 GB' },
    { bytes: 0.95e9,    words: 'About 1 GB' }
  ])('reads $bytes bytes as $words', ({ bytes, words }) => {
    expect(downloadOf({ bytes, tag: '1.3.0' })).toBe(words)
  })
})
