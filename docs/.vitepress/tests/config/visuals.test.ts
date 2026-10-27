import { describe, expect, it } from 'vitest'

import { FIGURES }             from '../../lib/config/figures.ts'
import { PLACED }              from '../../lib/config/placements.ts'
import { OPENINGS, SANDBOX }   from '../../lib/shared/site/content-schemas.ts'
import { projectFacts }        from '../../lib/shared/site/manifest.ts'
import { built }               from '../common/sandbox/built.ts'

/**
 * Every drawing a widget draws in its place, which stands as no visual of its own.
 */
const RESTING = new Set(Object.values(PLACED).flat().flatMap(placement => placement.rests ?? []))

describe('every visual the site places', () => {
  it('lists each opening but the sandbox’s cabinet, and each drawing no widget draws in its place, once each', () => {
    const keys = built.visuals.map(visual => visual.key)
    expect([new Set(keys).size, keys.toSorted()]).toStrictEqual([keys.length, [
      ...OPENINGS.filter(name => name !== SANDBOX), ...Object.keys(FIGURES).filter(name => !RESTING.has(name))
    ].toSorted()])
  })

  it('opens on the drawing beneath the front page’s title and keeps the first page each visual stands on', () => {
    const plate = built.visuals.find(visual => visual.key === 'plate')!
    expect([built.visuals[0]!.key, plate.page, plate.of !== undefined]).toStrictEqual(['two-ways', 'data/stations.md', true])
  })

  it('names the heading each visual stands under by its words and its id', () => {
    expect(built.visuals.find(visual => visual.key === 'ring')).toMatchObject({
      anchor: 'the-coverage-map', kind: 'widget', page: 'methods/schedule.md', section: 'The Coverage Map', wraps: true
    })
  })

  it('names the commit the checkout holds and the release and the repository the manifest names', () => {
    const { repository, version } = projectFacts(import.meta.url)
    expect([/^[\da-f]{40}$/u.test(built.commit), built.release, built.repository]).toStrictEqual([true, version, repository])
  })
})
