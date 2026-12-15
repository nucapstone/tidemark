import { describe, expect, it } from 'vitest'

import { USUAL }          from '../../../../../docs/.vitepress/lib/shared/heights/climb.ts'
import { TABLES }         from '../../../../../docs/.vitepress/lib/shared/network/datums.ts'
import { climb, datums }  from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/datums.ts'
import { contextOf }      from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }            from '../../../common/preview/preview.ts'

describe('the datum cards', () => {
  it('draws one dot for each gauge on the climb card', () => {
    const drawn = climb([0, 0, 800, 600], contextOf(KIT))
    expect(drawn.match(/<circle/gu)?.length).toBe(USUAL.length)
    expect(drawn).toContain('stroke-dasharray')
  })

  it('draws one bar for each NOAA station on the datums card', () => {
    const drawn = datums([0, 0, 800, 600], contextOf(KIT))
    expect(drawn.match(/<rect/gu)?.length).toBe(TABLES.length)
  })
})
