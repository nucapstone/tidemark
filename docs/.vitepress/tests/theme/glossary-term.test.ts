import { type VNode, isVNode }                            from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GlossaryTerm }  from '../../theme/components/glossary-term.ts'

/** What a render returns, since a component with no instance is driven through its setup. */
type Rendered = VNode & { children: unknown[], props: Record<string, unknown> }

/** VitePress resolves this against the site's own base only inside a build. */
vi.mock('vitepress', () => ({ withBase: (path: string) => `/under${path}` }))

const slots = { default: () => 'the words' }

// The component measures its card on the next frame, which a plain runtime does not offer,
// and closes on a timer, which the clock below runs forward for.
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** How long a card holds open, which is the time a pointer has to reach it. */
const SHUT = 300

/** Drives the component the way Vue would, and hands back a fresh render on demand. */
function mounted(term: string): { draw: () => Rendered, fire: (name: string, given?: unknown) => void } {
  const setup = GlossaryTerm.setup as unknown as
    (props: { term: string }, context: { slots: typeof slots }) => () => Rendered
  const render = setup({ term }, { slots })
  const fire = (name: string, given: unknown = {}): void => {
    (render().props[name] as (event: unknown) => void)(given)
  }
  return { draw: render, fire }
}

/** Everything the render put on the page, flattened, so a panel is found wherever it sits. */
function through(node: unknown, found: Rendered[] = []): Rendered[] {
  if (Array.isArray(node)) for (const child of node) through(child, found)
  else if (isVNode(node)) {
    found.push(node as Rendered)
    through((node as Rendered).children, found)
  }
  return found
}

const panelOf = (drawn: Rendered): Rendered | undefined =>
  through(drawn).find(node => node.props?.class === 'tm-term-card')

describe('a word the glossary explains', () => {
  it('stands as a span a reader can point at or tab onto', () => {
    const { draw } = mounted('datum')
    expect(draw().props).toMatchObject({ class: 'tm-term', tabindex: 0 })
  })

  it('carries the page’s own words rather than the entry’s name', () => {
    expect(mounted('datum').draw().children).toContain('the words')
  })

  it('says nothing beyond the words where the glossary carries no such entry', () => {
    const { draw } = mounted('a word nothing explains')
    expect(isVNode(draw())).toBe(false)
  })

  it('opens no panel until a reader reaches for it', () => {
    const { draw } = mounted('datum')
    expect(panelOf(draw())).toBeUndefined()
    expect(draw().props['aria-describedby']).toBeUndefined()
  })
})

describe('reaching for the entry', () => {
  it.each(['onPointerenter', 'onFocus'])('opens the panel on %s', name => {
    const { draw, fire } = mounted('datum')
    fire(name)
    expect(panelOf(draw())?.props.role).toBe('tooltip')
  })

  it.each(['onPointerleave', 'onBlur'])('closes the card on %s, once the beat to reach it has passed', name => {
    const { draw, fire } = mounted('datum')
    fire('onFocus')
    fire(name)
    expect(panelOf(draw())).toBeDefined()
    vi.advanceTimersByTime(SHUT)
    expect(panelOf(draw())).toBeUndefined()
  })

  it('holds the card open when a reader reaches it before that beat is out', () => {
    const { draw, fire } = mounted('datum')
    fire('onFocus')
    fire('onPointerleave')
    fire('onPointerenter')
    vi.advanceTimersByTime(SHUT)
    expect(panelOf(draw())).toBeDefined()
  })

  it('closes the panel on the escape key and leaves every other key alone', () => {
    const { draw, fire } = mounted('datum')
    fire('onFocus')
    fire('onKeydown', { key: 'a' })
    expect(panelOf(draw())).toBeDefined()
    fire('onKeydown', { key: 'Escape' })
    vi.advanceTimersByTime(SHUT)
    expect(panelOf(draw())).toBeUndefined()
  })

  it('points a screen reader at the panel it opened', () => {
    const { draw, fire } = mounted('datum')
    fire('onFocus')
    expect(draw().props['aria-describedby']).toBe(panelOf(draw())?.props.id)
  })

})

describe('what the panel says', () => {
  it('names the word and states what it means', () => {
    const { draw, fire } = mounted('datum')
    fire('onFocus')
    const said = JSON.stringify(through(panelOf(draw())!.children).map(node => node.children))
    expect(said).toContain('datum')
    expect(said).toContain('The surface a height is measured from')
  })

  it('offers the page that treats the word at length where the entry names one', () => {
    const { draw, fire } = mounted('survey')
    fire('onFocus')
    expect(through(panelOf(draw())!.children).some(node => node.props?.class === 'tm-term-more')).toBe(true)
  })

  // A page a component links to takes the base, which the renderer adds for Markdown alone.
  it('carries the site\u2019s own base on the page it offers', () => {
    const { draw, fire } = mounted('survey')
    fire('onFocus')
    const links = through(panelOf(draw())!.children)
      .map(node => node.props as { class?: string, href?: string } | null)
      .filter(props => props?.class === 'tm-term-more')
    expect(links.map(props => props?.href)).toStrictEqual(['/under/background/network'])
  })

  it('offers no such link where no page treats the word at length', () => {
    const { draw, fire } = mounted('granule')
    fire('onFocus')
    expect(through(panelOf(draw())!.children).some(node => node.props?.class === 'tm-term-more')).toBe(false)
  })

  it('gives every panel on a page an address of its own', () => {
    const [one, other] = [mounted('datum'), mounted('survey')]
    one.fire('onFocus')
    other.fire('onFocus')
    expect(panelOf(one.draw())?.props.id).not.toBe(panelOf(other.draw())?.props.id)
  })
})

describe('seating the panel', () => {
  it('measures where it fits once the browser has drawn it', () => {
    mounted('datum').fire('onFocus')
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce()
  })

  it('leaves the panel where it was when the word has not been drawn yet', () => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run() })
    const { draw, fire } = mounted('datum')
    fire('onFocus')
    expect(panelOf(draw())?.props.style).toStrictEqual({ left: '0px', top: '0px' })
  })
})
