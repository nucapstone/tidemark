import { describe, expect, it } from 'vitest'

import * as cabinet    from '../../../lib/shared/sandbox/cabinet.ts'
import { readingData } from '../../../lib/shared/sandbox/schemas.ts'
import { built }       from '../../common/sandbox/built.ts'
import { SIDEBAR }     from '../../common/site/sidebar.ts'

const READING = readingData(built.visuals)
const TITLES  = cabinet.titlesOf(SIDEBAR)
const visual  = (key: string) => built.visuals.find(each => each.key === key)!

describe('the cabinet’s drawers', () => {
  it('holds every visual that reads data, each in the drawer of its part of the site, in the order a reader meets them', () => {
    const drawers = cabinet.drawersOf(READING)
    expect([drawers.flatMap(drawer => drawer.visuals), drawers[0]!.name, drawers.every(drawer => drawer.visuals.length > 0)])
      .toStrictEqual([READING, 'The Front Page', true])
  })

  it('leaves out every visual its code alone draws', () => {
    expect(READING.map(each => each.key)).not.toContain('palette')
  })
})

describe('what the glass names of a visual', () => {
  it.each([
    { key: 'ring',  name: 'The Coverage Map', place: 'Methods · The Pass Schedule' },
    { key: 'cycle', name: 'The Network',      place: 'The Front Page'              },
    { key: 'clone', name: 'Data',             place: 'Data'                        }
  ])('names $key by its heading or its page, and where it stands', ({ key, name, place }) => {
    expect([cabinet.nameOf(visual(key), TITLES), cabinet.placeOf(visual(key), TITLES)]).toStrictEqual([name, place])
  })

  it.each([
    { key: 'ring',  route: '/methods/schedule#the-coverage-map' },
    { key: 'clone', route: '/data/'                             }
  ])('links $key to its section on its own page', ({ key, route }) => {
    expect(cabinet.routeOf(visual(key))).toBe(route)
  })
})
