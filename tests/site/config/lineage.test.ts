import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FIGURES }  from '../../../docs/.vitepress/lib/config/figures.ts'
import { readOf }   from '../../../docs/.vitepress/lib/config/lineage.ts'
import { OPENINGS } from '../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { DRAWN }    from '../../../docs/.vitepress/lib/shared/visual-cards/drawings/drawn.ts'
import { siteDir }  from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { scan }     from '../common/sandbox/built.ts'

/**
 * The folder `.vitepress` the registries sit under.
 */
const SITE = siteDir(import.meta.url)

describe('the module graph of every registry a visual is drawn from', () => {
  it('traces every opening and every drawing the registries name to the modules drawing it', () => {
    const named = new Set([...OPENINGS, ...Object.keys(FIGURES)])
    expect(Object.keys(scan.reached).filter(key => !named.has(key))).toStrictEqual([])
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
    { data: ['passes.json', 'schedule.json', 'stations.json'], key: 'ring',     table: 'region' },
    { data: ['example.json', 'passes.json', 'schedule.json', 'stations.json'], key: 'pass', table: null },
    { data: [],                                                key: 'palette',  table: 'region' },
    { data: [],                                                key: 'identity', table: null },
    { data: [],                                                key: 'measurement_sum', table: null },
    { data: ['passes.json', 'schedule.json', 'stations.json'], key: 'network_map', table: null }
  ])('reads $data for $key, whose values line takes its table from: $table', ({ data, key, table }) => {
    expect(readOf(scan, key)).toStrictEqual({ data, table })
  })

  it.each([
    { key: 'traced', table: 'own' },
    { key: 'crossing', table: 'own' },
    { key: 'pass-lanes', table: 'own' },
    { key: 'rail', table: null },
    { key: 'kit', table: 'shut' }
  ])('reads where $key sets its values line from through each binding it reads: $table', ({ key, table }) => {
    expect(readOf(scan, key).table).toBe(table)
  })

  it('leaves a data loader a module imports to the site’s build, which writes its data', () => {
    expect(scan.graph.get(path.join(SITE, 'theme/components/reproduce/suite.data.ts'))?.code).toBeNull()
  })

  it('reads nothing for a name no registry holds', () => {
    expect(readOf(scan, 'a drawing nothing defines')).toStrictEqual({ data: [], table: null })
  })
})
