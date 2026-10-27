import { describe, expect, it } from 'vitest'

import * as fields from '../../../lib/shared/sandbox/fields.ts'
import { DATA }    from '../../../lib/shared/sandbox/schemas.ts'
import { built }   from '../../common/sandbox/built.ts'

/**
 * The visual the build records under `key`.
 */
const visual = (key: string) => built.visuals.find(each => each.key === key)!

describe('the fields a stamp opens on', () => {
  it.each([
    { key: 'palette', words: ['Commit']                    },
    { key: 'catalog', words: ['Commit', 'Data']            },
    { key: 'ring',    words: ['Commit', 'Data', 'Release'] }
  ])('names $words for $key, a field only where the visual has one', ({ key, words }) => {
    expect(fields.fieldsOf(built, visual(key)).map(field => field.word)).toStrictEqual(words)
  })

  it('links the commit’s tree, the file it holds, and the release, each at the commit the build read', () => {
    const [commit, data, release] = fields.fieldsOf(built, visual('ring'))
    expect([commit!.href, data!.href, release!.href, commit!.label]).toStrictEqual([
      `${built.repository}/tree/${built.commit}`,
      `${built.repository}/blob/${built.commit}/docs/.vitepress/lib/rendered/schedule.json`,
      `${built.repository}/releases/tag/${built.release}`,
      built.commit.slice(0, 7)
    ])
  })

  it('names the file a release’s parts rebuild ahead of any other a visual reads', () => {
    expect([fields.fedBy(visual('ring')), fields.fedBy(visual('catalog')), fields.fedBy(visual('palette'))])
      .toStrictEqual(['schedule.json', 'stations.json', undefined])
  })
})

describe('what a file is read from', () => {
  it.each(Object.keys(DATA) as (keyof typeof DATA)[])('counts the parts %s is rebuilt from as lineage.json records them', datum => {
    expect(fields.partsOf(datum)).toBe(Object.values<number>(DATA[datum].parts).reduce((sum, count) => sum + count, 0))
  })

  it('marks a file a release’s parts rebuild with a pass’s ring and the station catalog with an anchor gauge', () => {
    expect([fields.markOf('schedule.json'), fields.markOf('stations.json')]).toStrictEqual(['pass-ring', 'gauge-anchor'])
  })
})
