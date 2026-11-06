import { describe, expect, it } from 'vitest'

import * as fields                            from '../../../lib/shared/sandbox/fields.ts'
import { DATA }                               from '../../../lib/shared/sandbox/schemas.ts'
import { DRAFTING, PUBLISHED, built, listed } from '../../common/sandbox/built.ts'

/**
 * The visual reading data the build records under `key`.
 */
const visual = (key: string) => listed.find(each => each.key === key)!

/**
 * A build whose version has moved past every release a file records, as
 * `[project].version` does once the week's bump merges.
 */
const MIDWEEK = { ...built, unreleased: '99.0.0' }

/**
 * Each file a release's parts rebuild, beside a visual reading it.
 */
const FED = [
  { file: 'example.json',  key: 'pass' },
  { file: 'schedule.json', key: 'ring' }
] as const

describe('the fields a stamp opens on', () => {
  it.each([
    { key: 'catalog', words: ['Commit', 'Data']            },
    { key: 'ring',    words: ['Commit', 'Data', 'Release'] }
  ])('names $words for $key, the release only where its file records one', ({ key, words }) => {
    expect(fields.fieldsOf(MIDWEEK, visual(key)).map(field => field.word)).toStrictEqual(words)
  })

  it('links the commit’s tree and the file it holds at the commit the build read, and the release the file records', () => {
    const [commit, data, release] = fields.fieldsOf(MIDWEEK, visual('ring'))
    expect([commit!.href, data!.href, release!.href, commit!.label]).toStrictEqual([
      `${built.repository}/tree/${built.commit}`,
      `${built.repository}/blob/${built.commit}/docs/.vitepress/lib/rendered/schedule.json`,
      `${built.repository}/releases/tag/${DATA['schedule.json'].release}`,
      built.commit.slice(0, 7)
    ])
  })

  it('links no release for a file fed by no parts while the build’s version has moved on', () => {
    expect([DATA['stations.json'].release, fields.fieldsOf(MIDWEEK, visual('catalog')).map(field => field.word)])
      .toStrictEqual([null, ['Commit', 'Data']])
  })

  it('names the file a release’s parts rebuild ahead of any other a visual reads', () => {
    expect([fields.fedBy(visual('ring')), fields.fedBy(visual('catalog'))]).toStrictEqual(['schedule.json', 'stations.json'])
  })
})

describe('the release a stamp names', () => {
  it.each(FED)('names the release $file records while the build’s version has moved past it', ({ file, key }) => {
    const { release } = DATA[file]
    expect(fields.fieldsOf(MIDWEEK, visual(key)).at(-1)).toStrictEqual({
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry the ${fields.partsOf(file).toLocaleString('en-US')} SWOT parts `
            + `${file} is rebuilt from`,
      word  : 'Release'
    })
  })

  it.each(FED)('names the release $file records as unreleased while the build’s version drafts it', ({ file, key }) => {
    const { release } = DATA[file]
    const milestone   = fields.milestoneOf(release!)
    expect(fields.fieldsOf(DRAFTING, visual(key)).at(-1)).toStrictEqual({
      href  : `${built.repository}/issues?q=milestone%3A%22${milestone}%22`,
      label : release,
      title : `Milestone ${milestone}, whose release ${release} is not yet published and will carry the `
            + `${fields.partsOf(file).toLocaleString('en-US')} SWOT parts ${file} is rebuilt from`,
      word  : 'Unreleased'
    })
  })

  it('links the release’s tag page once the build deploys it after its publication', () => {
    const { release } = DATA['schedule.json']
    expect(fields.fieldsOf(PUBLISHED, visual('ring')).at(-1)).toMatchObject({
      href: `${built.repository}/releases/tag/${release}`, word: 'Release'
    })
  })
})

describe('the milestone a release ships from', () => {
  it.each([
    { milestone: '1.2',    version: '1.2.0'  },
    { milestone: '0.10',   version: '0.10.0' },
    { milestone: '1.0',    version: '1.0.0'  },
    { milestone: '1.0.1',  version: '1.0.1'  },
    { milestone: '2.0.10', version: '2.0.10' }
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
