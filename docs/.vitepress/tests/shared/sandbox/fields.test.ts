import { describe, expect, it } from 'vitest'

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

describe('the fields a stamp opens on', () => {
  it.each([
    { key: 'catalog', words: ['Commit', 'Data', 'Release'] },
    { key: 'ring',    words: ['Commit', 'Data', 'Release'] }
  ])('names $words for $key, the release its file records', ({ key, words }) => {
    expect(fields.fieldsOf(built, visual(key)).map(field => field.word)).toStrictEqual(words)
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
    const { release } = DATA[file]
    expect(fields.fieldsOf(MIDWEEK, visual(key)).at(-1)).toStrictEqual({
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
    expect([fields.fedBy(visual('ring')), fields.fedBy(visual('catalog'))]).toStrictEqual(['schedule.json', 'stations.json'])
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
