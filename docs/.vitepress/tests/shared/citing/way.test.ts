import { describe, expect, it } from 'vitest'

import { type Followed, wayBack } from '../../../lib/shared/citing/way.ts'

/**
 * The third citation of one study on a page, as its number and the anchor
 * beside it name it.
 */
const THIRD: Followed = { anchor: 'footnote-ref-lichtman2025:2', entry: '#footnote-lichtman2025' }

describe('the way back from an entry in the list of sources', () => {
  it('is the arrow to the citation the reader followed, while its entry is the page’s target', () => {
    expect(wayBack('#footnote-lichtman2025', THIRD)).toBe('#footnote-ref-lichtman2025:2')
  })

  it.each([
    ['the address names another entry', '#footnote-rong2026', THIRD],
    ['the address names the citation the arrow returns to', '#footnote-ref-lichtman2025:2', THIRD],
    ['the address names no fragment', '', THIRD],
    ['the reader followed no citation, having opened the entry’s address', '#footnote-lichtman2025', undefined]
  ])('is no arrow where %s', (_, address, followed) => {
    expect(wayBack(address, followed)).toBeUndefined()
  })
})
