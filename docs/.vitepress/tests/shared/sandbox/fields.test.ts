import { describe, expect, it } from 'vitest'

import * as fields                                                        from '../../../lib/shared/sandbox/fields.ts'
import { DATA, type Stamped }                                             from '../../../lib/shared/sandbox/schemas.ts'
import { DRAFTING, LATER, MIDWEEK, PUBLISHED, built, listed, stationsAt } from '../../common/sandbox/built.ts'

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
 * Each file a release's parts rebuild, beside a visual reading it.
 */
const FED = [
  { file: 'example.json',  stamped: visual('pass') },
  { file: 'schedule.json', stamped: PAIRED          }
] as const

/**
 * The address of the milestone search `version` ships from.
 */
const milestoneLink = (version: string): string =>
  `${built.repository}/issues?q=milestone%3A%22${fields.milestoneOf(version)}%22`

describe('the fields a stamp opens on', () => {
  it('names the commit, the file, and the release its file records', () => {
    expect(fields.fieldsOf(MIDWEEK, visual('catalog')).map(field => field.word)).toStrictEqual(['Commit', 'Data', 'Release'])
  })

  it('links the commit’s tree and the file it holds at the commit the build read, and the release the file records', () => {
    const [commit, data, release] = fields.fieldsOf(MIDWEEK, PAIRED)
    expect([commit!.href, data!.href, release!.href, commit!.label]).toStrictEqual([
      `${built.repository}/tree/${built.commit}`,
      `${built.repository}/blob/${built.commit}/docs/.vitepress/lib/rendered/schedule.json`,
      `${built.repository}/releases/tag/${DATA['schedule.json'].release}`,
      built.commit.slice(0, 7)
    ])
  })

  it('names the service responses a file fed by no parts is rebuilt from', () => {
    const { release, responses } = DATA['stations.json']
    expect(fields.fieldsOf(MIDWEEK, visual('catalog')).at(-1)).toStrictEqual({
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry the ${responses.toLocaleString('en-US')} service responses stations.json is rebuilt from`,
      word  : 'Release'
    })
  })

  it('names the file a release’s parts rebuild ahead of any other a visual reads', () => {
    expect([
      fields.fedBy({ ...visual('ring'), data: ['stations.json', 'schedule.json'] }),
      fields.fedBy(visual('catalog'))
    ]).toStrictEqual(['schedule.json', 'stations.json'])
  })
})

describe('the releases a visual’s two files name', () => {
  it('names each file’s release where a visual’s two files differ', () => {
    stationsAt(LATER)
    const { release } = DATA['schedule.json']
    expect(fields.fieldsOf(MIDWEEK, PAIRED).slice(2)).toStrictEqual([
      {
        href  : `${built.repository}/releases/tag/${release}`,
        label : release,
        title : `Release ${release}, whose tars carry the ${fields.partsOf('schedule.json').toLocaleString('en-US')} SWOT parts schedule.json is rebuilt from`,
        word  : 'Release'
      },
      {
        href  : `${built.repository}/releases/tag/${LATER}`,
        label : LATER,
        title : `Release ${LATER}, whose tars carry the ${DATA['stations.json'].responses.toLocaleString('en-US')} service responses stations.json is rebuilt from`,
        word  : 'Release'
      }
    ])
  })

  it.each([
    { build: MIDWEEK,  name: 'one word over two published releases',                            words: [['Commit', 1], ['Data', 1], ['Release', 2]]                  },
    { build: DRAFTING, name: 'its own word over each of an unreleased and a published release', words: [['Commit', 1], ['Data', 1], ['Unreleased', 1], ['Release', 1]] }
  ])('sets $name', ({ build, words }) => {
    stationsAt(LATER)
    expect(fields.worded(build, PAIRED).map(([word, held]) => [word, held.length])).toStrictEqual(words)
  })

  it('collapses to one release naming both files where a visual’s two files match', () => {
    const { release } = DATA['schedule.json']
    stationsAt(release)
    expect(fields.fieldsOf(MIDWEEK, PAIRED).slice(2)).toStrictEqual([{
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry the ${fields.partsOf('schedule.json').toLocaleString('en-US')} SWOT parts schedule.json is rebuilt from and the ${DATA['stations.json'].responses.toLocaleString('en-US')} service responses stations.json is rebuilt from`,
      word  : 'Release'
    }])
  })
})

describe('the unreleased release among a visual’s two files', () => {
  it('collapses to one unreleased field naming both files where they share the drafted release', () => {
    const { release } = DATA['schedule.json']
    stationsAt(release)
    expect(fields.fieldsOf(DRAFTING, PAIRED).slice(2)).toStrictEqual([{
      href  : milestoneLink(release),
      label : release,
      title : `Milestone ${fields.milestoneOf(release)}, whose release ${release} is not yet published and will carry the ${fields.partsOf('schedule.json').toLocaleString('en-US')} SWOT parts schedule.json is rebuilt from and the ${DATA['stations.json'].responses.toLocaleString('en-US')} service responses stations.json is rebuilt from`,
      word  : 'Unreleased'
    }])
  })

  it('links the drafted release’s milestone beside the published release’s tag page', () => {
    stationsAt(LATER)
    expect(fields.fieldsOf(DRAFTING, PAIRED).slice(2).map(({ href, word }) => [word, href])).toStrictEqual([
      ['Unreleased', milestoneLink(DATA['schedule.json'].release)],
      ['Release', `${built.repository}/releases/tag/${LATER}`]
    ])
  })
})

describe('the release a stamp names', () => {
  it.each(FED)('names the release $file records while the build’s version has moved past it', ({ file, stamped }) => {
    stationsAt(LATER)
    const { release } = DATA[file]
    expect(fields.fieldsOf(MIDWEEK, stamped)[2]).toStrictEqual({
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry the ${fields.partsOf(file).toLocaleString('en-US')} SWOT parts ${file} is rebuilt from`,
      word  : 'Release'
    })
  })

  it.each(FED)('names the release $file records as unreleased while the build’s version drafts it', ({ file, stamped }) => {
    stationsAt(LATER)
    const { release } = DATA[file]
    expect(fields.fieldsOf({ ...built, unreleased: release }, stamped)[2]).toStrictEqual({
      href  : milestoneLink(release),
      label : release,
      title : `Milestone ${fields.milestoneOf(release)}, whose release ${release} is not yet published and will carry the `
            + `${fields.partsOf(file).toLocaleString('en-US')} SWOT parts ${file} is rebuilt from`,
      word  : 'Unreleased'
    })
  })

  it.each(listed.map(each => each.key))('links no tag page of the drafted release from the stamp of %s', key => {
    expect(fields.fieldsOf(DRAFTING, visual(key)).map(field => field.href))
      .not.toContain(`${built.repository}/releases/tag/${DRAFTING.unreleased}`)
  })

  it('links the release’s tag page once the build deploys it after its publication', () => {
    const { release } = DATA['schedule.json']
    expect(fields.fieldsOf(PUBLISHED, PAIRED).at(-1)).toMatchObject({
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
