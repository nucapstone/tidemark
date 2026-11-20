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
    expect([drawers.flatMap(drawer => drawer.visuals), drawers[0]!.name, drawers.filter(drawer => drawer.visuals.length === 0)])
      .toStrictEqual([READING, 'The Front Page', []])
  })

  it('leaves out every visual its code alone draws', () => {
    expect(READING.map(each => each.key)).not.toContain('palette')
  })
})

describe('what the glass names of a visual', () => {
  it.each([
    { key: 'ring',  name: 'The Coverage Map',          part: 'Methods',        place: 'Methods · The Pass Schedule'        },
    { key: 'cycle', name: 'The Network',               part: 'The Front Page', place: 'The Front Page'                     },
    { key: 'clone', name: 'Data',                      part: 'Data',           place: 'Data'                               },
    { key: 'plate', name: 'The Station Table’s Plate', part: 'Data',           place: 'Data · Inside the Station Catalog' }
  ])('names $key by its heading or its page, and where it stands', ({ key, name, part, place }) => {
    expect([cabinet.nameOf(visual(key), TITLES), cabinet.partNameOf(visual(key)), cabinet.placeOf(visual(key), TITLES)])
      .toStrictEqual([name, part, place])
  })

  it('gives every visual the sandbox lists a name no other visual shares', () => {
    const names = READING.map(each => cabinet.nameOf(each, TITLES))
    expect(new Set(names).size).toBe(names.length)
  })

  it.each([
    { key: 'ring',  route: '/methods/schedule#the-coverage-map' },
    { key: 'clone', route: '/data/'                             }
  ])('links $key to its section on its own page', ({ key, route }) => {
    expect(cabinet.routeOf(visual(key))).toBe(route)
  })
})

describe('the card of a visual the sandbox lists', () => {
  it.each(READING)('names the card of $key beside the page the sandbox builds for it', each => {
    expect(cabinet.cardOn(each)).toBe(cabinet.liftedOn(each).replace(/\.md$/u, '.png'))
  })

  it.each(READING)('describes $key by its name, the part of the site it stands in, and each file it reads', each => {
    expect(cabinet.describedAs('The Name', 'The Part', each))
      .toMatch(new RegExp(`^The Name, a visual of Tidemark's The Part drawn from ${RegExp.escape(each.data.join(' and '))}, beside `, 'u'))
  })
})
