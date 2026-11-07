import { afterEach, describe, expect, it, vi } from 'vitest'

import * as fields       from '../../../lib/shared/sandbox/fields.ts'
import { DATA }          from '../../../lib/shared/sandbox/schemas.ts'
import { built, listed } from '../../common/sandbox/built.ts'

/**
 * The visual reading data the build records under `key`.
 */
const visual = (key: string) => listed.find(each => each.key === key)!

/**
 * A build whose version has moved past every release a file records, as
 * `[project].version` does once the week's bump merges.
 */
const MIDWEEK = { ...built, release: '99.0.0' }

/**
 * A release no file records, which a test holds the station catalog at to read
 * a visual whose two files name different releases.
 */
const LATER = '99.1.0'

/**
 * Holds the station catalog at `release` for the one test calling it.
 */
const stationsAt = (release: string): void => {
  const stations = { ...DATA['stations.json'], release }
  vi.spyOn(DATA, 'stations.json', 'get').mockReturnValue(stations)
}

afterEach(() => { vi.restoreAllMocks() })

describe('the fields a stamp opens on', () => {
  it('names the commit, the file, and the release its file records', () => {
    expect(fields.fieldsOf(built, visual('catalog')).map(field => field.word)).toStrictEqual(['Commit', 'Data', 'Release'])
  })

  it('links the commit’s tree and the file it holds at the commit the build read, and the release the file records', () => {
    const [commit, data, release] = fields.fieldsOf(built, visual('ring'))
    expect([commit!.href, data!.href, release!.href, commit!.label]).toStrictEqual([
      `${built.repository}/tree/${built.commit}`,
      `${built.repository}/blob/${built.commit}/docs/.vitepress/lib/rendered/schedule.json`,
      `${built.repository}/releases/tag/${DATA['schedule.json'].release}`,
      built.commit.slice(0, 7)
    ])
  })

  it.each([
    { file: 'example.json',  key: 'pass' },
    { file: 'schedule.json', key: 'ring' }
  ] as const)('names the release $file records while the build’s version has moved past it', ({ file, key }) => {
    stationsAt(LATER)
    const { release } = DATA[file]
    expect(fields.fieldsOf(MIDWEEK, visual(key))[2]).toStrictEqual({
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry the ${fields.partsOf(file).toLocaleString('en-US')} SWOT parts ${file} is rebuilt from`,
      word  : 'Release'
    })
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
    expect(fields.fieldsOf(built, visual('ring')).slice(2)).toStrictEqual([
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

  it('sets a visual’s two releases under one word', () => {
    stationsAt(LATER)
    expect(fields.worded(built, visual('ring')).map(([word, held]) => [word, held.length])).toStrictEqual([
      ['Commit', 1],
      ['Data', 1],
      ['Release', 2]
    ])
  })

  it('collapses to one release naming both files where a visual’s two files match', () => {
    const { release } = DATA['schedule.json']
    stationsAt(release)
    expect(fields.fieldsOf(built, visual('ring')).slice(2)).toStrictEqual([{
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry the ${fields.partsOf('schedule.json').toLocaleString('en-US')} SWOT parts schedule.json is rebuilt from and the ${DATA['stations.json'].responses.toLocaleString('en-US')} service responses stations.json is rebuilt from`,
      word  : 'Release'
    }])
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
