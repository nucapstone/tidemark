// @vitest-environment happy-dom
import DefaultTheme                                         from 'vitepress/theme-without-fonts'
import { afterEach, beforeEach, describe, expect, it, vi }  from 'vitest'
import { type EffectScope, type VNode, effectScope, h }      from 'vue'

import { FIGURE }        from '../../lib/config/placements.ts'
import { GLOSSARY_TERM } from '../../lib/glossary/entries.ts'
import { Layout }        from '../../theme/components/layout/layout.ts'
import { useOctober }    from '../../theme/components/layout/season.ts'
import theme             from '../../theme/index.ts'

// The default theme reads virtual modules only a VitePress build has, so `site:build` loads the real one.
vi.mock('vitepress/theme-without-fonts', () => ({ default: { Layout: { name: 'Layout' } } }))
vi.mock('../../theme/components/layout/season.ts', () => ({ useOctober: vi.fn<() => void>() }))
// VitePress resolves an address against the site's own base only inside a build.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  withBase: (path: string) => `/under${path}`
}))

type Setup = (props: { name: string }, context: { slots: { default?: () => VNode[] } }) => () => VNode | null

/**
 * The scope each test hands the theme its app in, stopped once the test ends,
 * so a listener the theme registers in one test never receives another test's
 * events.
 */
let scope: EffectScope

/**
 * A page citing one source twice and then a second source once, each entry in
 * the list of sources carrying an arrow back to each of its citations.
 */
const PAGE = [['a', ''], ['a', ':1'], ['b', '']].map(([key, sub]) => `<sup class="footnote-ref">`
  + `<a href="#footnote-${key}">1</a><a class="footnote-anchor" id="footnote-ref-${key}${sub}"></a></sup>`).join(' ')
  + '<ol><li id="footnote-a"><p>A. <a href="#footnote-ref-a" class="footnote-backref">↩︎</a>'
  + ' <a href="#footnote-ref-a:1" class="footnote-backref">↩︎</a></p></li>'
  + '<li id="footnote-b"><p>B. <a href="#footnote-ref-b" class="footnote-backref">↩︎</a></p></li></ol>'

beforeEach(() => { scope = effectScope() })
afterEach(() => { scope.stop() })

/**
 * Hands the theme `app` as VitePress does, inside the test's scope.
 */
const enhance = (app: object): void => scope.run(() => theme.enhanceApp!({ app } as never))

/**
 * Clicks the citation at `index`, where the router stands in to take the
 * jump unless `taken` is unset.
 */
const follow = (index: number, taken = true): void => {
  if (taken) window.addEventListener('click', event => { event.preventDefault() }, { capture: true, once: true })
  document.querySelectorAll('.footnote-ref a[href]')[index]!
    .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
}

/**
 * Moves to `address`, its history entry holding `state`, and announces it, as
 * the router does for a jump within the page.
 */
const jump = (address: string, state: unknown = null): void => {
  history.pushState(state, '', address)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/**
 * The address of each back arrow the page marks as the way to where the
 * reader came from.
 */
const marked = (): (string | null)[] => [...document.querySelectorAll('.footnote-backref[aria-current="location"]')]
  .map(arrow => arrow.getAttribute('href'))

function registered(name: string, words?: () => VNode[]): VNode | null {
  let held: { setup: Setup } | undefined
  enhance({ component: (named: string, given: never) => { if (named === FIGURE) held = given } })
  return held!.setup({ name }, { slots: words ? { default: words } : {} })()
}

describe('the theme', () => {
  it('extends the default theme with the site’s own layout, rather than replacing it', () => {
    expect(theme.extends).toBe(DefaultTheme)
    expect(theme.Layout).toBe(Layout)
  })

  it('marks the page’s root through October from its own setup, once for every page', () => {
    theme.setup!()
    expect(useOctober).toHaveBeenCalledOnce()
  })
})

describe('what the theme hands the renderer', () => {
  it('registers the word the glossary explains and the drawing a section carries', () => {
    const named: string[] = []
    enhance({ component: (name: string) => named.push(name) })
    expect(named).toStrictEqual([GLOSSARY_TERM, FIGURE])
  })

  it('draws whichever figure the rule that placed it named', () => {
    const figure = registered('identity')
    expect(figure?.props?.class).toBe('tr tm-opening tm-identity')
  })

  it('draws nothing for a name no drawing answers to, rather than an empty frame', () => {
    expect(registered('a drawing the theme has never had')).toBeNull()
  })

  it('hands a drawing that wraps its section the section’s own words', () => {
    const words = [h('p', {}, 'The section’s own words.')]
    const cards = registered('inputs', () => words)
    expect((cards!.children as VNode[]).at(-1)).toBe(words[0])
  })
})

describe('the address a jump within the page names', () => {
  it('becomes the document’s target, the entry keeping the state the router left it', () => {
    enhance({ component: () => null })
    const replace = vi.spyOn(location, 'replace').mockImplementation(() => { history.replaceState(null, '') })
    jump('/page#footnote-a', { scrollPosition: 12 })
    expect(replace).toHaveBeenCalledWith(location.href)
    expect(history.state).toStrictEqual({ scrollPosition: 12 })
  })

  it('is left alone where the address names no fragment, since replaying it would reload the page', () => {
    enhance({ component: () => null })
    const replace = vi.spyOn(location, 'replace').mockReturnValue()
    jump('/page')
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('the back arrow a followed citation marks', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE
    vi.spyOn(location, 'replace').mockReturnValue()
    enhance({ component: () => null })
    jump('/page')
  })

  it('marks the arrow back to the citation followed, and that arrow alone', () => {
    follow(1)
    jump('/page#footnote-a')
    expect(marked()).toStrictEqual(['#footnote-ref-a:1'])
  })

  it('moves the mark to the citation followed next, though the address already names its entry', () => {
    follow(1)
    jump('/page#footnote-a')
    follow(0)
    expect(marked()).toStrictEqual(['#footnote-ref-a'])
  })

  it('clears the mark from every other entry’s arrows when a citation of another source is followed', () => {
    follow(1)
    jump('/page#footnote-a')
    follow(2)
    jump('/page#footnote-b')
    expect(marked()).toStrictEqual(['#footnote-ref-b'])
  })

  it('clears the mark at the next jump no citation starts, such as the way back', () => {
    follow(1)
    jump('/page#footnote-a')
    jump('/page#footnote-ref-a:1')
    expect(marked()).toStrictEqual([])
  })

  it('marks no arrow where the reader opens the entry’s address with no citation followed', () => {
    jump('/page#footnote-a')
    expect(marked()).toStrictEqual([])
  })

  it('marks no arrow where the router leaves the click alone, as for one opening a new tab', () => {
    follow(1, false)
    jump('/page#footnote-a')
    expect(marked()).toStrictEqual([])
  })
})
