import { existsSync }           from 'node:fs'
import path                     from 'node:path'
import { describe, expect, it } from 'vitest'

import { CLOSES }                     from '../../lib/config/openings.ts'
import { SOURCES, besides, numbered } from '../../lib/config/sources.ts'
import { FOCUSES }                    from '../../lib/shared/paint.ts'
import { pagesDir }                   from '../../lib/shared/paths.ts'

const pages = pagesDir(import.meta.url)

describe('the four sources', () => {
  it('holds one for each source the drawing numbers', () => {
    expect(SOURCES).toHaveLength(FOCUSES.length)
  })

  // The number beside a page and the number on the figure are one fact, not two.
  it.each(FOCUSES)('numbers %s as the drawing numbers its own pip', focus => {
    const source = SOURCES.find(one => one.page.endsWith(`/${focus}`))!
    expect(numbered(source)).toBe(FOCUSES.indexOf(focus) + 1)
  })

  it.each(SOURCES)('$title leads to a page the site builds', source => {
    expect(existsSync(path.join(pages, `${source.page.replace(/^\//u, '')}.md`))).toBe(true)
  })

  it.each(SOURCES)('$title says what its source is in a full sentence', source => {
    expect(source.says.trim().endsWith('.')).toBe(true)
    expect(source.says).not.toMatch(/—|[a-z]; [a-z]/u)
  })

  it('closes each of those four pages on the rail that leads to the other three', () => {
    const closed = Object.keys(CLOSES).toSorted()
    expect(closed).toStrictEqual(FOCUSES.map(focus => `related-work/${focus}.md`).toSorted())
  })

  it.each(Object.keys(CLOSES))('%s is a page the site builds', page => {
    expect(existsSync(path.join(pages, page))).toBe(true)
  })

  it.each(Object.keys(CLOSES))('leaves %s off the rail it closes on, which a reader is already on', page => {
    expect(besides(page).map(source => `${source.page.slice(1)}.md`)).not.toContain(page)
    expect(besides(page)).toHaveLength(SOURCES.length - 1)
  })

  it('keeps all four on the rail of the page that names none of them', () => {
    expect(besides('related-work/index.md')).toHaveLength(SOURCES.length)
    expect(besides()).toHaveLength(SOURCES.length)
  })
})
