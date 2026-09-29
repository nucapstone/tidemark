import { describe, expect, it } from 'vitest'

import * as emblems from '../../../lib/shared/identity/emblems.ts'
import * as palette from '../../../lib/shared/palette.ts'

describe('the marks the project sets', () => {
  it('runs in the order the palette files them', () => {
    expect(emblems.PATHS).toStrictEqual(Object.keys(palette.EMBLEMS))
  })

  it.each(emblems.PATHS)('reads what %s draws, leaving the sheet that colors it behind', path => {
    const { across, down, inked } = emblems.DRAWN[path]
    expect([inked.includes('<style'), inked.includes('class="m"'), across > 0, down > 0])
      .toStrictEqual([false, true, true, true])
  })

  it('names a mark as its file does', () => {
    expect(emblems.PATHS.map(emblems.named)).toStrictEqual(['logo.svg', 'title.svg', 'favicon.svg'])
  })

  it('gathers something for each mark under its path', () => {
    expect(emblems.eachMark(emblems.named)['docs/public/favicon.svg']).toBe('favicon.svg')
  })
})
