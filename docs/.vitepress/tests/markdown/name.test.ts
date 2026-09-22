import { describe, expect, it } from 'vitest'

import { NAME_MARK, nameMark } from '../../lib/markdown/name.ts'
import { SITE_TITLE }          from '../../lib/shared/constants.ts'
import { renderer }            from '../common/renderer.ts'

const md = await renderer(nameMark)

const painted = `<span class="${NAME_MARK}">${SITE_TITLE}</span>`

const count = (source: string): number => md.render(source).split(painted).length - 1

describe('painting the project name', () => {
  it('wraps each mention a page makes in its own span', () => {
    expect(count(`So ${SITE_TITLE} compares them, and ${SITE_TITLE} reports.`)).toBe(2)
  })

  it('keeps the name itself as the words inside the span, and the sentence around it', () => {
    expect(md.render(`by ${SITE_TITLE}.`)).toBe(`<p>by ${painted}.</p>\n`)
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    const html = md.render(`# ${SITE_TITLE}\n\n${SITE_TITLE} again`)
    expect(html.split('</h1>')[0]).not.toContain(painted)
    expect(count(`# ${SITE_TITLE}\n\n${SITE_TITLE} again`)).toBe(1)
  })

  it('leaves a code span alone, since the package is written in lower case there', () => {
    expect(count(`the \`${SITE_TITLE}\` command`)).toBe(0)
  })

  it.each([`${SITE_TITLE}s`, `pre-${SITE_TITLE}`, `${SITE_TITLE}_run`, SITE_TITLE.toLowerCase()])(
    'reads %s as part of another word rather than as the name',
    content => expect(count(content)).toBe(0)
  )
})
