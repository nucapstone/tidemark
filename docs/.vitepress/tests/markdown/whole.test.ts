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
