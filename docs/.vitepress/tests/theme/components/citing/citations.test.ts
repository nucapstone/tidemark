// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick }                                       from 'vue'

import { useCitations } from '../../../../theme/components/citing/citations.ts'
import { scoped }       from '../../../common/harness/mounting.ts'

/**
 * A page citing one source twice and then a second source once, each entry in
 * the list of sources carrying an arrow back to each of its citations.
 */
const PAGE = [['a', ''], ['a', ':1'], ['b', '']].map(([key, sub]) => `<sup class="footnote-ref">`
  + `<a href="#footnote-${key}">1</a><a class="footnote-anchor" id="footnote-ref-${key}${sub}"></a></sup>`).join(' ')
  + '<ol><li id="footnote-a"><p>A. <a href="#footnote-ref-a" class="footnote-backref">↩︎</a>'
  + ' <a href="#footnote-ref-a:1" class="footnote-backref">↩︎</a></p></li>'
  + '<li id="footnote-b"><p>B. <a href="#footnote-ref-b" class="footnote-backref">↩︎</a></p></li></ol>'

/**
 * Wires the page's citations, as the theme does for every page, in a scope
 * stopped once the test ends, so a listener one test registers never receives
 * another test's events.
 */
const wire = (): void => scoped(useCitations)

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

describe('the address a jump within the page names', () => {
  it('becomes the document’s target, the entry keeping the state the router left it', () => {
    wire()
    const replace = vi.spyOn(location, 'replace').mockImplementation(() => { history.replaceState(null, '') })
    jump('/page#footnote-a', { scrollPosition: 12 })
    expect(replace).toHaveBeenCalledWith(location.href)
    expect(history.state).toStrictEqual({ scrollPosition: 12 })
  })

  it('is left alone where the address names no fragment, since replaying it would reload the page', () => {
    wire()
    const replace = vi.spyOn(location, 'replace').mockReturnValue()
    jump('/page')
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('the back arrow a followed citation marks', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE
    vi.spyOn(location, 'replace').mockReturnValue()
    wire()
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

describe('the pennants a page flies', () => {
  let observed: ResizeObserverCallback | undefined

  /**
   * Lays one pennant out with its corner at `left` and `top`, then has the
   * page's observer report a resize, as a laid out page does.
   */
  const resized = async (hold: HTMLElement, left: number, top: number): Promise<void> => {
    vi.spyOn(hold, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: left, y: top }))
    await nextTick()
    observed!([], {} as ResizeObserver)
  }

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
      disconnect = vi.fn<() => void>()
      observe    = vi.fn<() => void>()
      constructor(callback: ResizeObserverCallback) { observed = callback }
    })
    vi.stubGlobal('devicePixelRatio', 2)
    document.body.innerHTML = '<div class="vp-doc"><span class="tm-pennant tm-pennant-flown"></span></div>'
    wire()
  })

  afterEach(() => { vi.unstubAllGlobals() })

  it('moves each pennant by the part of a device pixel its corner stands off one', async () => {
    const hold = document.querySelector<HTMLElement>('.tm-pennant')!
    await resized(hold, 10.125, 20.875)
    expect([hold.style.left, hold.style.top]).toStrictEqual(['-0.125px', '0.125px'])
  })

  it('moves every kind of pennant a page flies, in a sentence, beneath a drawing, and in the roles mock', async () => {
    document.body.innerHTML = '<div class="vp-doc"><span class="tm-pennant tm-pennant-flown"></span>'
      + '<li class="tm-pennant tm-pennant-named"></li><div class="tm-mock tm-pennant tm-pennant-flown"></div></div>'
    const pennants = [...document.querySelectorAll<HTMLElement>('.vp-doc > *')]
    for (const pennant of pennants) vi.spyOn(pennant, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: 4.375, y: 8.875 }))
    await nextTick()
    observed!([], {} as ResizeObserver)
    expect(pennants.map(pennant => [pennant.style.left, pennant.style.top])).toStrictEqual(Array.from(pennants, () => ['0.125px', '0.125px']))
  })

  it('takes its last move back out, so a pennant already on a device pixel moves no further', async () => {
    const hold = document.querySelector<HTMLElement>('.tm-pennant')!
    await resized(hold, 10.125, 20.875)
    await resized(hold, 10, 21)
    expect([hold.style.left, hold.style.top]).toStrictEqual(['-0.125px', '0.125px'])
  })
})
