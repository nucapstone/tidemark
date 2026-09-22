// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

import { GlossaryTerm }                      from '../../theme/components/glossary-term.ts'
import { after, drawnAtOnce, mounted, test } from '../common/mounting.ts'

const LEAVING = ['pointerleave', 'blur']
const SHUT    = 300

/** VitePress resolves this against the site's own base only inside a build. */
vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

const term  = (name: string) => mounted(GlossaryTerm, { term: name }, { default: () => 'the words' })
const word  = (): HTMLElement => document.querySelector('.tm-term')!
const panel = (): HTMLElement | null => document.querySelector('.tm-term-card')

const opened = async (name: string) => {
  const one = term(name)
  await one.fire(word(), 'focus')
  return one
}

describe('a word the glossary explains', () => {
  test('stands as a span a reader can point at or tab onto', () => {
    term('datum')
    expect(word().tagName).toBe('SPAN')
    expect(word().tabIndex).toBe(0)
  })

  test('carries the page’s own words rather than the entry’s name', () => {
    term('datum')
    expect(word().textContent).toBe('the words')
  })

  test('says nothing beyond the words where the glossary carries no such entry', () => {
    const { host } = term('a word nothing explains')
    expect(word()).toBeNull()
    expect(host.textContent).toBe('the words')
  })

  test('opens no panel until a reader reaches for it', () => {
    term('datum')
    expect(panel()).toBeNull()
    expect(word().getAttribute('aria-describedby')).toBeNull()
  })
})

describe('reaching for the entry', () => {
  test.each(['pointerenter', 'focus'])('opens the panel on %s', async sent => {
    const { fire } = term('datum')
    await fire(word(), sent)
    expect(panel()?.getAttribute('role')).toBe('tooltip')
  })

  test.each(LEAVING)('closes the card on %s, once the beat to reach it has passed', async sent => {
    const { fire } = await opened('datum')
    await fire(word(), sent)
    expect(panel()).not.toBeNull()
    await after(SHUT)
    expect(panel()).toBeNull()
  })

  test('holds the card open when a reader reaches it before that beat is out', async () => {
    const { fire } = await opened('datum')
    await fire(word(), 'pointerleave')
    await fire(word(), 'pointerenter')
    await after(SHUT)
    expect(panel()).not.toBeNull()
  })

  test('closes the panel on the escape key and leaves every other key alone', async () => {
    const { fire } = await opened('datum')
    await fire(word(), new KeyboardEvent('keydown', { key: 'a' }))
    await after(SHUT)
    expect(panel()).not.toBeNull()
    await fire(word(), new KeyboardEvent('keydown', { key: 'Escape' }))
    await after(SHUT)
    expect(panel()).toBeNull()
  })

  test('points a screen reader at the panel it opened', async () => {
    await opened('datum')
    expect(word().getAttribute('aria-describedby')).toBe(panel()!.id)
  })
})

describe('what the panel says', () => {
  test('names the word and states what it means', async () => {
    await opened('datum')
    expect(panel()!.textContent).toContain('datum')
    expect(panel()!.textContent).toContain('The surface a height is measured from')
  })

  // A page a component links to takes the base, which the renderer adds for Markdown alone.
  test('offers the page that treats the word at length, under the site’s own base', async () => {
    await opened('survey')
    expect([...panel()!.querySelectorAll<HTMLAnchorElement>('.tm-term-more:not(.tm-term-source)')]
      .map(link => link.getAttribute('href'))).toStrictEqual(['/under/background/network'])
  })

  test('offers no such link where no page treats the word at length', async () => {
    await opened('granule')
    expect(panel()!.querySelector('.tm-term-more:not(.tm-term-source)')).toBeNull()
  })

  test('gives every panel on a page an address of its own', async () => {
    const page = mounted({
      render: () => ['datum', 'survey'].map(name => h(GlossaryTerm, { term: name }, () => name))
    })
    await Promise.all([...document.querySelectorAll('.tm-term')].map(one => page.fire(one, 'focus')))
    const ids = [...document.querySelectorAll('.tm-term-card')].map(card => card.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('seating the panel', () => {
  test('measures where it fits once the browser has drawn it', async () => {
    await opened('datum')
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce()
  })

  test('leaves the panel where it was when the frame comes before the panel is drawn', async () => {
    drawnAtOnce()
    await opened('datum')
    expect([panel()!.style.left, panel()!.style.top]).toStrictEqual(['0px', '0px'])
  })
})
