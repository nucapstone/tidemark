import { describe, expect, it } from 'vitest'

import { NAME_MARK, nameMark } from '../../lib/markdown/name.ts'
import { SITE_TITLE }          from '../../lib/shared/constants.ts'
import * as markup             from '../common/markup.ts'
import { renderer }            from '../common/renderer.ts'

const md = await renderer(nameMark)

const painted = (source: string): markup.Held[] =>
  markup.elementsIn(md.render(source)).filter(one => markup.classesOf(one.node).includes(NAME_MARK))

describe('painting the project name', () => {
  it('wraps each mention a page makes in its own span', () => {
    expect(painted(`So ${SITE_TITLE} compares them, and ${SITE_TITLE} reports.`)).toHaveLength(2)
  })

  it('keeps the name itself as the words inside the span, and the sentence around it', () => {
    expect(md.render(`by ${SITE_TITLE}.`))
      .toBe(`<p>by <span class="${NAME_MARK}">${SITE_TITLE}</span>.</p>\n`)
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    const found = painted(`# ${SITE_TITLE}\n\n${SITE_TITLE} again`)
    expect(found.map(one => one.above.map(above => above.tag))).toStrictEqual([['p']])
  })

  it('leaves a code span alone, since the package is written in lower case there', () => {
    expect(painted(`the \`${SITE_TITLE}\` command`)).toHaveLength(0)
  })

  it.each([`${SITE_TITLE}s`, `pre-${SITE_TITLE}`, `${SITE_TITLE}_run`, SITE_TITLE.toLowerCase()])(
    'reads %s as part of another word rather than as the name',
    content => expect(painted(content)).toHaveLength(0)
  )
})
