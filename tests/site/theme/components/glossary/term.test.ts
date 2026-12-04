// @vitest-environment happy-dom
import { PAUSES }               from '@tidemark/kit/drawing'
import { mount }                from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

import { GlossaryTerm } from '../../../../../docs/.vitepress/theme/components/glossary/term.tsx'
import { after, test }  from '../../../common/harness/mounting.ts'

const LEAVING = ['pointerleave', 'blur']
const SHUT    = PAUSES.glossary

vi.hoisted(() => vi.resetModules())

/**
 * VitePress resolves this against the site's own base only inside a build.
 */
vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.resetModules()
})

const opened = async (name: string) => {
  const one = term(name)
  await one.trigger('focus')
  return one
}

const panel = (): HTMLElement | null => document.querySelector('[role=tooltip]')

const term = (name: string) =>
  mount(GlossaryTerm, { props: { term: name }, slots: { default: () => 'the words' } })

describe('a word the glossary explains', () => {
  test('stands as a span a reader can point at or tab onto', () => {
    const { element } = term('datum')
    expect([element.tagName, element.tabIndex]).toStrictEqual(['SPAN', 0])
  })

  test('carries the page’s own words rather than the entry’s name', () => {
    expect(term('datum').text()).toBe('the words')
  })

  test('says nothing beyond the words where the glossary carries no such entry', () => {
    const word = term('a word nothing explains')
    expect(word.find('[tabindex]').exists()).toBe(false)
    expect(word.text()).toBe('the words')
  })

  test('opens no panel until a reader reaches for it', () => {
    const word = term('datum')
    expect(panel()).toBeNull()
    expect(word.attributes('aria-describedby')).toBeUndefined()
  })
})

describe('reaching for the entry', () => {
  test('holds the card inside the window the page declares', async () => {
    await opened('datum')
    expect(document.body.innerHTML).toContain('calc(var(--tm-window) - var(--tm-space-24))')
  })

  test.each(['pointerenter', 'focus'])('opens the panel on %s', async sent => {
    await term('datum').trigger(sent)
    expect(panel()?.getAttribute('role')).toBe('tooltip')
  })

  test.each(LEAVING)('closes the card on %s, once the beat to reach it has passed', async sent => {
    const word = await opened('datum')
    await word.trigger(sent)
    expect(panel()).not.toBeNull()
    await after(SHUT)
    expect(panel()).toBeNull()
  })

  test('holds the card open when a reader reaches it before that beat is out', async () => {
    const word = await opened('datum')
    await word.trigger('pointerleave')
    await word.trigger('pointerenter')
    await after(SHUT)
    expect(panel()).not.toBeNull()
  })

  test('closes the panel on the escape key and leaves every other key alone', async () => {
    const word = await opened('datum')
    await word.trigger('keydown', { key: 'a' })
    await after(SHUT)
    expect(panel()).not.toBeNull()
    await word.trigger('keydown', { key: 'Escape' })
    await after(SHUT)
    expect(panel()).toBeNull()
  })

  test('points a screen reader at the panel it opened', async () => {
    const word = await opened('datum')
    expect(word.attributes('aria-describedby')).toBe(panel()!.id)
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
    expect([...panel()!.querySelectorAll<HTMLAnchorElement>('a:not([target])')]
      .map(link => link.getAttribute('href'))).toStrictEqual(['/under/background/network'])
  })

  test('offers no such link where no page treats the word at length', async () => {
    await opened('geoid')
    expect(panel()!.querySelector('a:not([target])')).toBeNull()
  })

  test('offers the outside source the entry cites, in a tab of its own', async () => {
    await opened('CO-OPS')
    const source = panel()!.querySelector<HTMLAnchorElement>('a[target]')!
    expect([source.getAttribute('href'), source.target, source.rel])
      .toStrictEqual(['https://tidesandcurrents.noaa.gov/', '_blank', 'noreferrer'])
  })

  test('gives every panel on a page an address of its own', async () => {
    const page = mount({
      render: () => ['datum', 'survey'].map(name => h(GlossaryTerm, { term: name }, () => name))
    })
    await Promise.all(page.findAll('[tabindex]').map(one => one.trigger('focus')))
    const ids = [...document.querySelectorAll('[role=tooltip]')].map(card => card.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('seating the panel', () => {
  test('measures the word once, when the panel opens beside it', async () => {
    const word     = term('datum')
    const measured = vi.spyOn(word.element, 'getBoundingClientRect')
    await word.trigger('focus')
    expect(measured).toHaveBeenCalledOnce()
  })

  test('seats the panel in the window rather than inside the paragraph it opened from', async () => {
    await opened('datum')
    expect(panel()!.style.left.endsWith('px')).toBe(true)
    expect(panel()!.style.top.endsWith('px')).toBe(true)
  })
})
