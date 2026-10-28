import { describe, expect, it } from 'vitest'

import * as emblems from '../../../lib/shared/identity/emblems.ts'
import * as palette from '../../../lib/shared/identity/palette.ts'

describe('the marks the project sets', () => {
  it('runs in the order the palette files them', () => {
    expect(emblems.PATHS).toStrictEqual(Object.keys(palette.EMBLEMS))
  })

  it.each(emblems.PATHS)('sets %s as an image of its whole file, the sheet that colors it within', path => {
    const file = decodeURIComponent(emblems.SOURCES[path].replace('data:image/svg+xml,', ''))
    expect([file.startsWith('<svg'), file.includes('<style'), file.includes('class="m"')])
      .toStrictEqual([true, true, true])
  })

  it('names a mark as its file does', () => {
    expect(emblems.PATHS.map(emblems.named))
      .toStrictEqual(['logo.svg', 'title.svg', 'touch.svg', 'favicon.svg'])
  })

  it('gathers something for each mark under its path', () => {
    expect(emblems.eachMark(emblems.named)['docs/public/favicon.svg']).toBe('favicon.svg')
  })
})
