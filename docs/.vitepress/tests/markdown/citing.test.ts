import { describe, expect, it } from 'vitest'

import * as citing from '../../lib/markdown/citing.ts'
import { marker }   from '../../lib/markdown/tokens.ts'
import { renderer } from '../common/site/renderer.ts'

const { CAPTION, CITE_CLOTH, CITE_HOLD, CITE_NUMBER, CITE_RUN } = citing

const md = await renderer(citing.citeMark, citing.captionMark, citing.runMark, citing.listMark)

/**
 * The opening of a run of citations as the run rule writes it, through the
 * word joiner ahead of the box holding its numbers and the cloth inside it.
 */
const RUN = `<span class="${CITE_RUN}">\u2060<span class="${CITE_HOLD}"><span class="${CITE_CLOTH}">`

/**
 * The opening of an entry in the list of sources through the panel its
 * pennant flies its number on.
 */
const PENNANT = `<span class="${CITE_HOLD} tm-pennant-listed"><span class="${CITE_CLOTH}"><span class="${CITE_NUMBER}">`

/**
 * A caption as `docs:render` writes it beneath the drawing `drawing`, listing
 * each source `keys` names under the short name `Source <key>`.
 */
const captioned = (drawing: string, ...keys: string[]): string =>
  `${marker(`${CAPTION}${drawing}`)} -->\n\nData from\n\n${keys.map(key => `- [^${key}] Source ${key}\n`).join('')}`
  + `\n${marker(`${CAPTION}${drawing}`, true)} -->\n\n`

/**
 * The number each entry on the page `source` flies, and the numbers its
 * citations in the prose show, by the entry's key.
 */
const flown = (source: string): Record<string, [string, string[]]> => {
  const html = md.render(source)
  const opens = new RegExp(`<li id="footnote-(\\w+)" class="footnote-item"><p>${PENNANT}(\\d+)<`, 'gu')
  return Object.fromEntries([...html.matchAll(opens)].map(([, key, number]) => [key!, [number!,
    [...html.matchAll(new RegExp(`<a class="${CITE_NUMBER}" href="#footnote-${key}">(\\d+)</a>`, 'gu'))].map(([, shown]) => shown!)]]))
}

const cited = (source: string): string[] => {
  const refs = md.parse(source, {})
    .flatMap(token => token.children ?? [])
    .filter(token => token.type === 'footnote_ref')
  const caption = md.renderer.rules.footnote_caption!
  return refs.map((_, index) => caption(refs, index, md.options, {}, md.renderer))
}

describe('how a citation is numbered', () => {
  it('numbers the first study on a page as one', () => {
    expect(cited('One[^a].\n\n[^a]: First.\n')).toStrictEqual(['1'])
  })

  it('numbers a second reference to one study exactly as it numbered the first', () => {
    expect(cited('One[^a], and again[^a], and again[^a].\n\n[^a]: First.\n'))
      .toStrictEqual(['1', '1', '1'])
  })

  it('keeps two studies apart, so a citation still says which one it points at', () => {
    expect(cited('One[^a], two[^b], three[^c].\n\n[^a]: A.\n[^b]: B.\n[^c]: C.\n'))
      .toStrictEqual(['1', '2', '3'])
  })
})

describe('joining the back links of one study', () => {
  it('joins every back link after a study’s first to the one before it, so the arrows wrap together', () => {
    const html = md.render('One[^a], again[^a], and again[^a].\n\n[^a]: A.\n')
    expect(html.match(/\u00A0<a href="#footnote-ref-a:\d"/gu)).toHaveLength(2)
    expect(html).toContain(' <a href="#footnote-ref-a" class="footnote-backref">')
  })
})

describe('naming the anchor a note takes', () => {
  it('names the note, its mark, and its back link for the study’s key', () => {
    const html = md.render('One[^lichtman2025].\n\n[^lichtman2025]: A.\n')
    expect(html).toContain(`<a class="${CITE_NUMBER}" href="#footnote-lichtman2025">`)
    expect(html).toContain('id="footnote-ref-lichtman2025"')
    expect(html).toContain('<li id="footnote-lichtman2025" class="footnote-item">')
    expect(html).toContain('<a href="#footnote-ref-lichtman2025" class="footnote-backref">')
  })

  it('keeps each anchor where a citation added above the note moves its number', () => {
    const before = md.render('One[^b].\n\n[^b]: B.\n')
    const after  = md.render('One[^a], two[^b].\n\n[^a]: A.\n[^b]: B.\n')
    expect(before).toContain('<li id="footnote-b" class="footnote-item">')
    expect(after).toContain('<li id="footnote-b" class="footnote-item">')
  })

  it('numbers an inline note, which carries no key to name it for', () => {
    expect(md.render('One^[An aside.].\n')).toContain('<li id="footnote1" class="footnote-item">')
  })

  it('escapes a label that would otherwise end the attribute it names', () => {
    expect(md.render('One[^a"b].\n\n[^a"b]: A.\n')).toContain('<li id="footnote-a&quot;b" class="footnote-item">')
  })
})

describe('the line of sources beneath a drawing', () => {
  const page = `${captioned('map', 'a', 'b')}A claim[^a].\n\n[^a]: A.\n[^b]: B.\n`

  it('sets the label over the list, each source its number ahead of its name', () => {
    expect(md.render(page)).toContain([
      '<div class="tm-caption">\n<p class="caps tm-caption-label">Data from</p>\n<ul class="caps tm-caption-list">\n',
      `<li class="tm-pennant tm-pennant-named"><sup class="footnote-ref"><a class="${CITE_NUMBER}" aria-label="Source 1" href="#footnote-a">1</a>`,
      '<a class="footnote-anchor" id="footnote-ref-a"></a></sup><span class="tm-pennant-name">Source a</span></li>\n'
    ].join(''))
  })

  it('closes the line before the closing marker, so the line moves with its drawing whole', () => {
    expect(md.render(page)).toContain(`</ul>\n</div>\n${marker(`${CAPTION}map`, true)} -->`)
  })

  it('numbers a listed source and the same entry cited in the prose alike, under one number', () => {
    const html = md.render(page)
    expect(html).toContain(`<a class="${CITE_NUMBER}" aria-label="Source 2" href="#footnote-b">2</a>`)
    expect(html).toContain(`<a class="${CITE_NUMBER}" href="#footnote-a">1</a>`)
  })

  it('holds a source the line lists in no run, and the same entry cited in the prose in one', () => {
    const html = md.render(page)
    expect(html).toContain('<li class="tm-pennant tm-pennant-named"><sup class="footnote-ref">')
    expect(html.match(new RegExp(CITE_RUN, 'gu'))).toHaveLength(1)
  })

  it('sets the line after the list apart from the label, as the link to a seal crediting a source', () => {
    const credited = page.replace('- [^b] Source b\n', '- [^b] Source b\n\n[Credits ↓](/data/#a)\n')
    expect(md.render(credited))
      .toContain('</ul>\n<p class="caps tm-caption-credit"><a href="/data/#a">Credits ↓</a></p>\n</div>')
  })

  it('sets every caption a page carries', () => {
    expect(md.render(`${captioned('map', 'a')}${captioned('cycle', 'b')}[^a]: A.\n[^b]: B.\n`).match(/<div class="tm-caption">/gu))
      .toHaveLength(2)
  })

  it('leaves a list outside a caption as the page wrote it', () => {
    expect(md.render('- [^a] A\n\n[^a]: A.\n')).toContain(`<li>${RUN}<sup class="footnote-ref"><a class="${CITE_NUMBER}" href="#footnote-a">1</a>`)
  })
})

describe('holding a run of citations together', () => {
  it('holds the citations a sentence writes one straight after another in one run', () => {
    const html = md.render('All[^a][^b][^c].\n\n[^a]: A.\n[^b]: B.\n[^c]: C.\n')
    expect(html.match(new RegExp(CITE_RUN, 'gu'))).toHaveLength(1)
    expect(html).toContain(`All${RUN}<sup class="footnote-ref">`)
    expect(html).toContain('</sup></span></span>\u2060</span>.')
  })

  it('flies every number of a run on the one cloth inside its box', () => {
    const html = md.render('All[^a][^b].\n\n[^a]: A.\n[^b]: B.\n')
    expect(html.slice(0, html.indexOf('footnotes-sep')).match(new RegExp(CITE_CLOTH, 'gu'))).toHaveLength(1)
    expect(html).toContain(`${RUN}<sup class="footnote-ref"><a class="${CITE_NUMBER}" href="#footnote-a">1</a>`)
    expect(html).toContain(`<a class="${CITE_NUMBER}" href="#footnote-b">2</a><a class="footnote-anchor" id="footnote-ref-b"></a></sup></span></span>`)
  })

  it('holds a lone citation as a run of its own', () => {
    expect(md.render('One[^a].\n\n[^a]: A.\n')).toContain(`One${RUN}<sup class="footnote-ref"><a class="${CITE_NUMBER}" href="#footnote-a">1</a>`)
  })

  it('opens a run of its own wherever text or a space parts two citations', () => {
    const html = md.render('One[^a], two[^b], and [^a] [^b].\n\n[^a]: A.\n[^b]: B.\n')
    expect(html.match(new RegExp(CITE_RUN, 'gu'))).toHaveLength(4)
  })

  it('holds a citation inside emphasis in a run inside that emphasis', () => {
    expect(md.render('*Cited[^a]*\n\n[^a]: A.\n')).toContain(`<em>Cited${RUN}`)
  })
})

describe('the number each entry in the list of sources flies', () => {
  it('opens each entry’s first paragraph on its pennant, its number on the cloth', () => {
    expect(md.render('One[^a].\n\n[^a]: A.\n'))
      .toContain(`<li id="footnote-a" class="footnote-item"><p>${PENNANT}1</span></span></span>A.`)
  })

  it('flies the number every citation of the entry shows, in the order the page first cites each', () => {
    expect(flown('One[^b], two[^a], again[^b], and[^c].\n\n[^a]: A.\n[^b]: B.\n[^c]: C.\n')).toStrictEqual({
      a: ['2', ['2']],
      b: ['1', ['1', '1']],
      c: ['3', ['3']]
    })
  })

  it.each([1, 9, 10])('writes number %i bare, one figure or two, for the sheet to set on one panel', number => {
    const keys = Array.from({ length: number }, (_, index) => `s${index}`)
    const page = `${keys.map(key => `Claim[^${key}].`).join(' ')}\n\n${keys.map(key => `[^${key}]: Source.\n`).join('')}`
    expect(md.render(page)).toContain(`${PENNANT}${number}</span>`)
  })

  it('flies the number of an inline note, which carries no key, the same way', () => {
    expect(md.render('One^[An aside.].\n')).toContain(`<p>${PENNANT}1</span></span></span>An aside.`)
  })

  it('flies one pennant on each entry, however many paragraphs the entry holds', () => {
    expect(md.render('One[^a].\n\n[^a]: A.\n\n    More.\n').match(/tm-pennant-listed/gu)).toHaveLength(1)
  })
})
