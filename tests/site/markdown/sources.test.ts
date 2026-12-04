import { describe, expect, it } from 'vitest'

import { citeMark }          from '../../../docs/.vitepress/lib/markdown/citing.ts'
import { markdownRules }     from '../../../docs/.vitepress/lib/markdown/rules.ts'
import { PAGES, markdownOf } from '../common/site/pages.ts'
import { renderer }          from '../common/site/renderer.ts'

const md   = await renderer(citeMark)
const site = await renderer(markdownRules)

/**
 * The opening of the span the render rule sets a part of an entry in.
 */
const part = (name: string): string => `<span class="tm-source-${name}">`

/**
 * The opening of the span holding a quotation mark or a stop, which stays in
 * the text a reader copies and out of view.
 */
const HIDDEN = '<span class="visually-hidden">'

/**
 * The opening of the span holding an entry's names and year, set in small
 * capitals.
 */
const WHO = '<span class="caps tm-source-who">'

/**
 * The title `T` between its marks, each mark a span of its own.
 */
const TITLE = `${part('title')}${HIDDEN}&quot;</span>T${HIDDEN}.&quot;</span></span>`

/**
 * The address `https://a.org` in the span holding it.
 */
const ADDRESS = `${part('link')}<a href="https://a.org" target="_blank" rel="noreferrer">`
  + 'https://a.org</a></span>'

/**
 * What `definition` renders to as an entry on a page citing it, its opening
 * paragraph's words through to the arrows back to the citation.
 */
const entry = (definition: string): string => {
  const html = md.render(`One[^a].\n\n[^a]: ${definition}\n`)
  return html.slice(html.indexOf('<p>', html.indexOf('footnote-item')) + 3, html.indexOf(part('ways')))
}

/**
 * Every page the site ships that holds a definition.
 */
const CITING = PAGES.filter(page => /^\[\^/mu.test(markdownOf(page)))

/**
 * Each venue a definition can carry, as its case's name, the definition, the
 * venue's parts, and the stop closing the address.
 */
const VENUES = [
  [
    'a venue with its volume and pages',
    'A 2025. "T." *J* 12(8): 951. <https://a.org>',
    `<em>J</em> ${part('issue')}12(8): 951.</span>`,
    ''
  ],
  [
    'a publisher',
    'A 2025. "T." *P*. <https://a.org>.',
    `<em>P</em>${part('issue')}.</span>`,
    `${HIDDEN}.</span>`
  ],
  [
    'a version ahead of a publisher',
    'A 2025. "T." Version 3. *P*. <https://a.org>.',
    `Version 3. <em>P</em>${part('issue')}.</span>`,
    `${HIDDEN}.</span>`
  ],
  [
    'a version alone',
    'A 2025. "T." Version 3.6.0. <https://a.org>.',
    `${part('issue')}Version 3.6.0.</span>`,
    `${HIDDEN}.</span>`
  ]
]

describe('the parts of a definition', () => {
  it.each(VENUES)('sets the names and the year, the title, %s, and the address', (_, definition, venue, stop) => {
    expect(entry(definition)).toBe(
      `${WHO}A 2025${HIDDEN}.</span></span> ${TITLE} ${part('venue')}${venue}</span> ${ADDRESS}${stop}`
    )
  })

  it('sets a product with neither a version nor a publisher with no venue', () => {
    expect(entry('A 2025. "T." <https://a.org>.'))
      .toBe(`${WHO}A 2025${HIDDEN}.</span></span> ${TITLE} ${ADDRESS}${HIDDEN}.</span>`)
  })

  it.each(['?', '!'])('keeps the %s a title closes on as one of the title’s words', mark => {
    expect(entry(`A 2025. "Is T${mark}" <https://a.org>.`))
      .toContain(`${HIDDEN}&quot;</span>Is T${mark}${HIDDEN}&quot;</span></span>`)
  })

  it.each([
    ['no year', 'A. "T." *J* 1. <https://a.org>'],
    ['no quoted title', 'A 2025. T. <https://a.org>'],
    ['a title never closed', 'A 2025. "T. <https://a.org>'],
    ['no address', 'A 2025. "T." *J* 1.'],
    ['nothing past its title', 'A 2025. "T."'],
    ['words past its address', 'A 2025. "T." <https://a.org>. Accessed 2024.'],
    ['a line broken ahead of its address', 'A 2025. "T."\n    <https://a.org>.']
  ])('leaves a definition with %s as the page wrote it', (_, definition) => {
    expect(entry(definition)).not.toContain('tm-source')
  })

  it('leaves a paragraph outside the list of sources as the page wrote it', () => {
    expect(md.render('A 2025. "T." <https://a.org>.\n')).not.toContain('tm-source')
  })
})

describe('the arrows back to an entry’s citations', () => {
  it('gathers every arrow of an entry in one span closing the entry’s words', () => {
    const html = md.render('One[^a], again[^a], and again[^a].\n\n[^a]: A.\n')
    expect(html.split(part('ways'))).toHaveLength(2)
    expect(html).toMatch(/tm-source-ways">(?: *\u00A0?<a [^>]*footnote-backref[^>]*>[^<]*<\/a>){3}<\/span><\/p>/u)
  })

  it('gathers each entry’s arrows apart from the next entry’s', () => {
    expect(md.render('One[^a], two[^b].\n\n[^a]: A.\n[^b]: B.\n').split(part('ways'))).toHaveLength(3)
  })
})

describe('every definition the site ships, under all the site’s rules', () => {
  it('flies an entry’s names straight from its pennant', () => {
    expect(site.render('One[^a].\n\n[^a]: A 2025. "T." <https://a.org>.\n'))
      .toContain(`<span class="tm-pennant-figure">1</span></span></span>${WHO}`)
  })

  it.each(CITING)('sets the names, the title, and the address of each entry on %s', page => {
    const entries = site.render(markdownOf(page), { relativePath: page }).split('<li id="footnote-').slice(1)
    expect(entries.filter(one => ![WHO, part('title'), part('link')].every(held => one.includes(held))))
      .toStrictEqual([])
  })

  it('keeps every word of a definition holding a word another rule marks', () => {
    const definition = 'SWOT 2025. "The KaRIn Height of a Tide Gauge in NAVD 88." Version D. *NASA*. '
      + '<https://doi.org/10.5067/SWOT-SSH-D>.'
    const words      = site.render(`One[^a].\n\n[^a]: ${definition}\n`)
      .replaceAll(/<[^>]+>/gu, '')
      .replaceAll('&quot;', '"')
    expect(words).toContain(definition.replaceAll(/[*<>]/gu, ''))
  })
})
