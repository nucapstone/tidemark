import { describe, expect, it } from 'vitest'

import * as fields                            from '../../../../docs/.vitepress/lib/shared/sandbox/fields.ts'
import { DATA, type Stamped }                 from '../../../../docs/.vitepress/lib/shared/sandbox/schemas.ts'
import { DRAFTING, PUBLISHED, built, listed } from '../../common/sandbox/built.ts'

/**
 * The visual reading data the build records under `key`.
 */
const visual = (key: string) => listed.find(each => each.key === key)!

/**
 * The ring map's stamp over its schedule and its stations alone, a visual
 * reading two files.
 */
const PAIRED: Stamped = { ...visual('ring'), data: ['schedule.json', 'stations.json'] }

/**
 * The address of the milestone search `version` ships from.
 */
const milestoneLink = (version: string): string =>
  `${built.repository}/issues?q=milestone%3A%22${fields.milestoneOf(version)}%22`

describe('the fields a stamp opens on', () => {
  it('links the commit’s tree, the file it holds at that commit, and the release the build’s version names', () => {
    const [commit, data, release] = fields.fieldsOf(PUBLISHED, PAIRED)
    expect([commit!.href, data!.href, release!.href, commit!.label]).toStrictEqual([
      `${built.repository}/tree/${built.commit}`,
      `${built.repository}/blob/${built.commit}/docs/.vitepress/lib/rendered/schedule.json`,
      `${built.repository}/releases/tag/${built.release}`,
      built.commit.slice(0, 7)
    ])
  })

  it('names the file a release’s parts rebuild ahead of any other a visual reads', () => {
    expect([
      fields.fedBy({ ...visual('ring'), data: ['stations.json', 'schedule.json'] }),
      fields.fedBy(visual('catalog'))
    ]).toStrictEqual(['schedule.json', 'stations.json'])
  })
})

describe('the one release a visual’s two files name', () => {
  const carried = `the ${fields.partsOf('schedule.json').toLocaleString('en-US')} SWOT parts schedule.json is rebuilt from `
                + `and the ${DATA['stations.json'].responses.toLocaleString('en-US')} service responses stations.json is rebuilt from`

  it.each([
    {
      href       : milestoneLink(built.release),
      provenance : DRAFTING,
      title      : `Milestone ${fields.milestoneOf(built.release)}, whose release ${built.release} `
                 + `is not yet published and will carry ${carried}`,
      word       : 'Unreleased'
    },
    {
      href       : `${built.repository}/releases/tag/${built.release}`,
      provenance : PUBLISHED,
      title      : `Release ${built.release}, whose tars carry ${carried}`,
      word       : 'Release'
    }
  ])('names both files in one field under $word', ({ href, provenance, title, word }) => {
    expect(fields.fieldsOf(provenance, PAIRED).slice(2)).toStrictEqual([{ href, label: built.release, title, word }])
  })

  it.each([
    { provenance: DRAFTING,  word: 'Unreleased' },
    { provenance: PUBLISHED, word: 'Release'    }
  ])('sets one field under each word, the last $word', ({ provenance, word }) => {
    expect(fields.worded(provenance, PAIRED).map(([each, held]) => [each, held.length]))
      .toStrictEqual([['Commit', 1], ['Data', 1], [word, 1]])
  })
})

describe('the milestone a release ships from', () => {
  it.each([
    { milestone: '1.2',    version: '1.2.0'      },
    { milestone: '0.10',   version: '0.10.0'     },
    { milestone: '1.0',    version: '1.0.0'      },
    { milestone: '1.0.1',  version: '1.0.1'      },
    { milestone: '2.0.10', version: '2.0.10'     },
    { milestone: '2.0',    version: '2.0.0.dev0' },
    { milestone: '2.1.3',  version: '2.1.3.dev2' }
  ])('ships $version from milestone $milestone', ({ milestone, version }) => {
    expect(fields.milestoneOf(version)).toBe(milestone)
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
