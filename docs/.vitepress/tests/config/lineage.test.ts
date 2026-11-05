import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FIGURES }  from '../../lib/config/figures.ts'
import { readOf }   from '../../lib/config/lineage.ts'
import { OPENINGS } from '../../lib/shared/site/content-schemas.ts'
import { DRAWN }    from '../../lib/shared/visual-cards/drawings/drawn.ts'
import { siteDir }  from '../../lib/shared/site/paths.ts'
import { scan }     from '../common/sandbox/built.ts'

/**
 * The folder `.vitepress` the registries sit under.
 */
const SITE = siteDir(import.meta.url)

describe('the module graph of every registry a visual is drawn from', () => {
  it('traces every opening and every drawing the registries name to the modules drawing it, and what a spread writes', () => {
    const named = new Set([...OPENINGS, ...Object.keys(FIGURES)])
    expect(Object.keys(scan.reached).filter(key => !named.has(key))).toStrictEqual(['...'])
  })

  it('reads a drawing a spread into its registry writes through the bindings the spread reads, and no type', () => {
    expect(scan.reached['...']).toStrictEqual([path.join(SITE, 'lib/shared/drawing/paint.ts')])
  })

  it('traces each card to the modules its drawing reaches, beside the frame every card sets it in', () => {
    const frame = path.join(SITE, 'lib/shared/visual-cards/frame/card.ts')
    expect([Object.keys(scan.carded), scan.carded.coast]).toStrictEqual([
      Object.keys(DRAWN), expect.arrayContaining([path.join(SITE, 'lib/shared/visual-cards/drawings/coast.ts'), frame])
    ])
  })

  it('traces an opening the theme loads apart from the page to the module its import names', () => {
    expect(scan.reached.ring).toContain(path.join(SITE, 'theme/components/schedule/ring/map.tsx'))
  })

  it.each([
    { data: ['schedule.json', 'stations.json'], key: 'ring',     valued: true  },
    { data: ['example.json'],                   key: 'pass',     valued: false },
    { data: [],                                 key: 'palette',  valued: true  },
    { data: [],                                 key: 'identity', valued: false },
    { data: [],                                 key: 'error_gauge', valued: false },
    { data: ['schedule.json', 'stations.json'], key: 'network_map', valued: false }
  ])('reads $data for $key, which sets a values line: $valued', ({ data, key, valued }) => {
    expect(readOf(scan, key)).toStrictEqual({ data, valued })
  })

  it('reads nothing for a name no registry holds', () => {
    expect(readOf(scan, 'a drawing nothing defines')).toStrictEqual({ data: [], valued: false })
  })
})
