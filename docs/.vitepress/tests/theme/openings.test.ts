import { type VNode, isVNode }      from 'vue'
import { describe, expect, it, vi }  from 'vitest'

/** VitePress resolves this against the site's own base only inside a build. */
vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

import { OPENINGS } from '../../lib/config/openings.ts'
import { SOURCES }  from '../../lib/config/sources.ts'
import { opening }  from '../../theme/components/openings.ts'

/** Everything the drawing put on the page, flattened, so a mark is found wherever it sits. */
function through(node: unknown, found: VNode[] = []): VNode[] {
  if (Array.isArray(node)) for (const child of node) through(child, found)
  else if (isVNode(node)) {
    found.push(node)
    through(node.children, found)
  }
  return found
}

const classes = (drawn: VNode): string[] =>
  through(drawn).map(node => String((node.props as { class?: string } | null)?.class ?? ''))

/** Every plain run of words the drawing carries, wherever it sits among the nodes. */
function words(drawn: VNode): string {
  const said: string[] = []
  const read = (node: unknown): void => {
    if (typeof node === 'string') said.push(node)
    else if (Array.isArray(node)) for (const child of node) read(child)
    else if (isVNode(node)) read(node.children)
  }
  read(drawn)
  return said.join(' ')
}

describe('a page that opens on a drawing', () => {
  it.each(OPENINGS)('draws %s', named => {
    expect(isVNode(opening(named))).toBe(true)
  })

  it.each([undefined, '', 'a drawing nothing defines', 7])('draws nothing for %s', named => {
    expect(opening(named)).toBeNull()
  })
})

describe('the two ways', () => {
  const drawn = opening('two-ways')!

  it('leads on the line the splash turns on, stated rather than asked', () => {
    expect(words(drawn)).toContain('Two ways to establish an elevation.')
    expect(words(drawn)).not.toContain('?')
  })

  it('sets the two answers apart, one for today and one for what the project asks', () => {
    expect(classes(drawn)).toContain('tm-way tm-way-now')
    expect(classes(drawn)).toContain('tm-way tm-way-asks')
  })

  it('names who does the measuring on each side', () => {
    expect(words(drawn)).toContain('A crew, on site')
    expect(words(drawn)).toContain('A satellite, overhead')
  })
})

describe('the source rail', () => {
  const drawn = opening('sources')!

  it('leads to every page that takes one source in full', () => {
    const led = through(drawn)
      .map(node => (node.props as { href?: string } | null)?.href)
      .filter(Boolean)
    expect(led).toStrictEqual(SOURCES.map(source => `/under${source.page}`))
  })

  it('numbers them as the drawing numbers its own pips', () => {
    expect(words(drawn).split(' ').filter(said => /^0\d$/u.test(said)))
      .toStrictEqual(['01', '02', '03', '04'])
  })
})

describe('the identity', () => {
  const drawn = opening('identity')!

  it.each(['z', 'h', 'd'])('carries the %s term', letter => {
    expect(words(drawn).split(' ')).toContain(letter)
  })

  it('reads as one sum for anyone who cannot see it', () => {
    const said = through(drawn)
      .map(node => node.props as { 'aria-label'?: string, role?: string } | null)
      .find(props => props?.role === 'img')
    expect(said?.['aria-label']).toBe('z equals h plus d')
  })

  it('gives each term the tone of whatever supplies it', () => {
    const painted = classes(drawn)
    expect(painted).toContain('tm-sum-term tm-sum-unknown')
    expect(painted).toContain('tm-sum-term tm-sum-satellite')
    expect(painted).toContain('tm-sum-term tm-sum-gauge')
  })

  it('names what each term is, beneath the sum they make', () => {
    expect(words(drawn)).toContain('The elevation of the sensor')
    expect(words(drawn)).toContain('The height of the water')
    expect(words(drawn)).toContain('The distance down to the water')
  })

  it('says which of the three a survey is needed for', () => {
    expect(words(drawn)).toContain('Only one of the three has to be surveyed.')
  })
})
