import { describe, expect, it } from 'vitest'

import { CLOSES }           from '../../lib/config/openings.ts'
import { SOURCES, besides } from '../../lib/config/sources.ts'
import { FOCUSES }          from '../../lib/shared/drawing/paint.ts'
import { fileOf }           from '../../lib/shared/site/routes.ts'
import { markdownOf }       from '../common/site/pages.ts'

describe('the four sources', () => {
  it('holds one for each source the drawing numbers', () => {
    expect(SOURCES).toHaveLength(FOCUSES.length)
  })

  // The number beside a page and the number on the figure are one fact, not two.
  it.each(FOCUSES)('numbers %s as the drawing numbers its own pip', focus => {
    const source = SOURCES.find(one => one.page.endsWith(`/${focus}`))!
    expect(source.number).toBe(FOCUSES.indexOf(focus) + 1)
  })

  it.each(SOURCES)('$title leads to a page the site builds, under the name its route reads', source => {
    expect(source.page).toLeadToAPage()
    expect(fileOf(source.page)).toBe(source.file)
  })

  it.each(SOURCES)('$title says what its source is in a full sentence', source => {
    expect(source.says).toBeHouseSentence()
  })

  it('closes each of those four pages on the rail that leads to the other three', () => {
    const closed = Object.keys(CLOSES).toSorted()
    expect(closed).toStrictEqual(FOCUSES.map(focus => `studies/${focus}.md`).toSorted())
  })

  it.each(Object.keys(CLOSES))('leaves %s off the rail it closes on, which a reader is already on', page => {
    expect(besides(page).map(source => source.file)).not.toContain(page)
    expect(besides(page)).toHaveLength(SOURCES.length - 1)
  })

  it.each(Object.keys(CLOSES))('sets out %s under the sections every source page carries, in the same order', page => {
    expect(markdownOf(page).match(/^## .+$/gmu)).toStrictEqual([
      '## The Error Itself',
      '## Its Measured Size',
      '## Workarounds in the Studies'
    ])
  })

  it('keeps all four on the rail of the page that names none of them', () => {
    expect(besides('studies/index.md')).toHaveLength(SOURCES.length)
    expect(besides()).toHaveLength(SOURCES.length)
  })
})
