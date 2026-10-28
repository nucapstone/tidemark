import { describe, expect, it } from 'vitest'

import { WHOLE_MARK, wholeMark } from '../../lib/markdown/whole.ts'
import { renderer }              from '../common/site/renderer.ts'

const md = await renderer(wholeMark)

const kept = (source: string): string[] => [...md.render(source).matchAll(/<span class="tm-whole">([^<]*)<\/span>/gu)]
  .map(found => found[1]!)

describe('keeping a run on one line', () => {
  it.each([
    ['a trend of 58.7 mm a year', '58.7 mm'],
    ['within 1,000 km of the coast', '1,000 km'],
    ['an area of 1 km² around it', '1 km²'],
    ['heights above NAVD 88 here', 'NAVD 88'],
    ['the OSTM/Jason-2 mission', 'Jason-2'],
    ['a 120-day period', '120-day'],
    ['the NOAA CO-OPS series', 'CO-OPS']
  ])('keeps the run in “%s” whole', (source, run) => {
    expect(kept(source)).toStrictEqual([run])
  })

  it('wraps the run in a span of its own and leaves the sentence around it as written', () => {
    expect(md.render('a 6 cm offset')).toBe(`<p>a <span class="${WHOLE_MARK}">6 cm</span> offset</p>\n`)
  })

  it('reaches the words of a link as well as the prose around it', () => {
    expect(kept('[CO-OPS](https://tidesandcurrents.noaa.gov/)')).toStrictEqual(['CO-OPS'])
  })
})

describe('leaving a run as written', () => {
  it.each(['3 miles off', 'a Ka-band radar', 'the years 2014 and 2019', 'a well-surveyed site'])(
    'finds nothing to keep whole in “%s”',
    source => expect(kept(source)).toStrictEqual([])
  )

  it('leaves a heading alone, since its words reach the page outline', () => {
    expect(kept('# A 5 cm Goal')).toStrictEqual([])
  })

  it('leaves a code span alone', () => {
    expect(kept('the `58.7 mm` literal')).toStrictEqual([])
  })
})

/**
 * The words of each link `source` renders, as the renderer writes them.
 */
const broken = (source: string): string[] => md.render(source)
  .split(/<a [^>]*>|<\/a>/u)
  .filter((_, index) => index % 2 === 1)

describe('breaking an address a page prints as its own link', () => {
  it.each([
    ['<https://example.org/a/b?c=d>', 'https://example.org/|a/|b|?c=d'],
    ['<https://doi.org/10.5067/SWOT-SSH-D>', 'https://doi.org/|10.5067/|SWOT-SSH-D'],
    ['<https://example.org/data/SWOT-SSH/x>', 'https://example.org/|data/|SWOT-SSH/|x'],
    ['<https://dashboard.hohonu.io/>', 'https://dashboard.hohonu.io/'],
    ['<https://example.org//a/b>', 'https://example.org//a/|b']
  ])('breaks %s after each slash and before its query alone', (source, parts) => {
    const [link] = broken(source)
    expect(link!.split('<wbr>').map(part => part.replaceAll(/<\/?span[^>]*>/gu, ''))).toStrictEqual(parts.split('|'))
  })

  it('keeps each part whole, so no line opens on the address\u2019s own punctuation', () => {
    expect(broken('<https://example.org/a-b/c>')).toStrictEqual([
      `<span class="${WHOLE_MARK}">https://example.org/</span><wbr><span class="${WHOLE_MARK}">a-b/</span><wbr>`
      + `<span class="${WHOLE_MARK}">c</span>`
    ])
  })

  it('breaks an address markdown-it finds in the prose as well', () => {
    expect(broken('See https://example.org/a/b here.')[0]).toContain('<wbr>')
  })

  it('breaks every address a paragraph prints', () => {
    expect(broken('<https://example.org/a> and <https://example.org/b>').filter(link => link.includes('<wbr>'))).toHaveLength(2)
  })

  it('leaves a link with words of its own as the page wrote them', () => {
    expect(broken('[the service](https://example.org/a/b)')).toStrictEqual(['the service'])
  })
})
