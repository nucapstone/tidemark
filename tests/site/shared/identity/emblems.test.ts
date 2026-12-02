import { describe, expect, it } from 'vitest'

import * as emblems from '../../../../docs/.vitepress/lib/shared/identity/emblems.ts'

describe('the marks the project sets', () => {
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
