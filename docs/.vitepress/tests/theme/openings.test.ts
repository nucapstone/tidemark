// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { render }                   from 'vue'

/** VitePress resolves this against the site's own base only inside a build. */
vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

import { OPENINGS } from '../../lib/config/openings.ts'
import { SOURCES }  from '../../lib/config/sources.ts'
import { opening }  from '../../theme/components/openings.ts'

const drawn = (named: string): HTMLElement => {
  const host = document.createElement('div')
  render(opening(named), host)
  return host
}

describe('a page that opens on a drawing', () => {
  it.each(OPENINGS)('draws %s', named => {
    expect(drawn(named).childElementCount).toBeGreaterThan(0)
  })

  it.each([undefined, '', 'a drawing nothing defines', 7])('draws nothing for %s', named => {
    expect(opening(named)).toBeNull()
  })
})

describe('the two ways', () => {
  const ways = drawn('two-ways')

  it('leads on the line the splash turns on, stated rather than asked', () => {
    expect(ways.textContent).toContain('Two ways to establish an elevation.')
    expect(ways.textContent).not.toContain('?')
  })

  it('sets the two answers apart, one for today and one for what the project asks', () => {
    expect(ways.querySelector('.tm-way.tm-way-now')).not.toBeNull()
    expect(ways.querySelector('.tm-way.tm-way-asks')).not.toBeNull()
  })

  it('names who does the measuring on each side', () => {
    expect(ways.textContent).toContain('A crew, on site')
    expect(ways.textContent).toContain('A satellite, overhead')
  })
})

describe('the source rail', () => {
  const rail = drawn('sources')

  it('leads to every page that takes one source in full', () => {
    expect([...rail.querySelectorAll('a')].map(link => link.getAttribute('href')))
      .toStrictEqual(SOURCES.map(source => `/under${source.page}`))
  })

  it('numbers them as the drawing numbers its own pips', () => {
    expect([...rail.querySelectorAll('.tm-source-number')].map(number => number.textContent))
      .toStrictEqual(['01', '02', '03', '04'])
  })
})

describe('the identity', () => {
  const sum = drawn('identity')

  it.each(['z', 'h', 'd'])('carries the %s term', letter => {
    expect([...sum.querySelectorAll('.tm-sum-term')].map(term => term.textContent)).toContain(letter)
  })

  it('reads as one sum for anyone who cannot see it', () => {
    expect(sum.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('z equals h plus d')
  })

  it('gives each term the tone of whatever supplies it', () => {
    for (const tone of ['unknown', 'satellite', 'gauge']) {
      expect(sum.querySelector(`.tm-sum-term.tm-sum-${tone}`)).not.toBeNull()
    }
  })

  it('names what each term is, beneath the sum they make', () => {
    expect(sum.textContent).toContain('The elevation of the sensor')
    expect(sum.textContent).toContain('The height of the water')
    expect(sum.textContent).toContain('The distance down to the water')
  })

  it('says which of the three a survey is needed for', () => {
    expect(sum.textContent).toContain('Only one of the three has to be surveyed.')
  })
})
