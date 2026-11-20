import { describe, expect, it, vi } from 'vitest'

import { FORMULAS }                       from '../../lib/config/formulas.ts'
import { markdownRules }                  from '../../lib/markdown/rules.ts'
import { SWATCH_MARK }                    from '../../lib/markdown/swatch.ts'
import { LENGTH_ORDER, lettered, tinted } from '../../lib/shared/drawing/letters.ts'
import { PLATE_MARK }                     from '../../lib/shared/drawing/paint.ts'
import * as markup                        from '../common/harness/markup.ts'
import { markdownOf }                     from '../common/site/pages.ts'
import { renderer }                       from '../common/site/renderer.ts'

const site = await renderer(markdownRules)

/**
 * A sentence holding a formula over every length and one letter naming none.
 */
const SUM = 'The fit reads $h + d = z + a$ at each pass.'

const rendered = (page: string): markup.Held[] =>
  markup.elementsIn(site.render(markdownOf(page), { relativePath: page }))

describe('the rules the site adds, against a page the site ships', () => {
  it('sets a drawing a page embeds inside the page rather than loading it as an image', () => {
    const page = markup.elementsIn(site.render('![A drawing](figures/measurement_sum.svg)', { relativePath: 'embedding.md' }))
    expect(page.flatMap(one => markup.classesOf(one.node))).toContain(PLATE_MARK)
    expect(page.filter(markup.figured)).toStrictEqual([])
  })

  it.each(['../figures/measurement_sum.svg', '/tidemark/assets/measurement_sum.B-zK8eyx.svg'])(
    'detects a drawing loaded as an image from %s',
    source => {
      expect(markup.elementsIn(`<img src="${source}">`).filter(markup.figured)).toHaveLength(1)
    }
  )

  it('sets a swatch beside every hex the identity page writes, each one a color of the palette', () => {
    const page = site.render(markdownOf('identity/index.md'), { relativePath: 'identity/index.md' })
    expect(page.match(/<code>#[0-9a-f]{6}<\/code>/gu)).toBeNull()
    expect(page).toContain(`<code class="${SWATCH_MARK}"`)
  })

  it('sets each length the network page names beneath its drawing as that length’s letter', () => {
    const set = rendered('background/network.md').filter(one => one.node.tag === 'var')
    expect(new Set(set.map(one => markup.classesOf(one.node).join(' '))))
      .toStrictEqual(new Set(LENGTH_ORDER.map(lettered)))
  })

  // The committed file paints itself by the desktop's scheme rather than by the theme's class.
  it('leaves the drawing to the sheet the site serves rather than giving it rules of its own', () => {
    expect(rendered('studies/errors.md').map(one => one.node.tag)).not.toContain('style')
  })
})

describe('the formulas a page writes between dollar signs', () => {
  it('sets an inline formula with KaTeX', () => {
    expect(site.render('A pass gives $h + d = z$ at the gauge.')).toContain('class="katex"')
  })

  it('sets a formula on lines of its own as a display', () => {
    expect(site.render('$$\nh + d = z\n$$')).toContain('class="katex-display"')
  })

  it('sets the sum the network page writes beneath its drawing with KaTeX, and its costs as text', () => {
    const page = site.render(markdownOf('background/network.md'), { relativePath: 'background/network.md' })
    expect(page).toContain('class="katex"')
    expect(page).toContain('$75,000 to more than $1,000,000')
  })

  it.for(LENGTH_ORDER)('paints the length %s inside a formula in its letter’s color', length => {
    expect(site.render(SUM)).toMatch(new RegExp(`mathnormal ${tinted(length)}"[^>]*>${length}<`, 'u'))
  })

  it('paints no other letter inside a formula', () => {
    const sum = site.render(SUM)
    expect(sum).toContain('<span class="mord mathnormal">a</span>')
    expect(sum).toContain(`${tinted('z')}" style="margin-right:`)
  })

  it.each([
    { scripts: [`<script>\nimport '${FORMULAS}'\n</script>`], says: 'imports the sheet’s module on a page setting one', words: 'A pass gives $h + d = z$.' },
    { scripts: [],                                             says: 'leaves a page setting none as it was written',  words: 'A pass gives \\$75,000.'  }
  ])('$says', ({ scripts, words }) => {
    const env: Record<string, unknown> = {}
    site.render(words, env)
    expect((env.sfcBlocks as { scripts: { content: string }[] }).scripts.map(script => script.content)).toStrictEqual(scripts)
  })

  it('leaves a dollar amount written with a backslash as text', () => {
    const amounts = site.render('A station costs \\$75,000 to more than \\$1,000,000.')
    expect(amounts).not.toContain('katex')
    expect(amounts).toContain('$75,000 to more than $1,000,000')
  })
})

describe('the order the rules walk a page in', () => {
  it('marks words behind the inline rules, then keeps runs whole, marks shared keys, sets captions, holds runs of citations, flies the list’s numbers, places drawings, and shares the sandbox last', async () => {
    const built = await renderer()
    const after = vi.spyOn(built.core.ruler, 'after')
    const push  = vi.spyOn(built.core.ruler, 'push')
    markdownRules(built)
    expect(after.mock.calls.filter(([anchor]) => anchor === 'inline').map(([, name]) => name))
      .toStrictEqual(['tidemark-glossary', 'tidemark-length', 'tidemark-name', 'tidemark-swatch'])
    expect(push.mock.calls.map(([name]) => name).slice(-7)).toStrictEqual([
      'tidemark-whole', 'tidemark-joins', 'tidemark-caption', 'tidemark-cite-run', 'tidemark-cite-list', 'tidemark-figures', 'tidemark-sandbox'
    ])
  })

  it('places the drawings after the rules that mark a word, so a heading is one by the time the placing reads it', async () => {
    const built = await renderer()
    const after = vi.spyOn(built.core.ruler, 'after')
    const push  = vi.spyOn(built.core.ruler, 'push')
    markdownRules(built)
    const marked = Math.max(...after.mock.invocationCallOrder)
    const placing = push.mock.calls.findIndex(([name]) => name === 'tidemark-figures')
    expect(push.mock.invocationCallOrder[placing]).toBeGreaterThan(marked)
  })
})
