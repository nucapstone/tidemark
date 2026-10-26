import { describe, expect, it } from 'vitest'

import { CAPTION, CITE_HOLD, CITE_RUN, captionMark, citeMark, runMark } from '../../lib/markdown/citing.ts'
import { marker }                                                       from '../../lib/markdown/tokens.ts'
import { renderer }                                                     from '../common/site/renderer.ts'

const md = await renderer(citeMark, captionMark, runMark)

/**
 * The opening of a run of citations as the run rule writes it, through the
 * word joiner ahead of the box holding its numbers.
 */
const RUN = `<span class="${CITE_RUN}">\u2060<span class="${CITE_HOLD}">`

/**
 * A caption as `docs:render` writes it beneath the drawing `drawing`, listing
 * each source `keys` names under the short name `Source <key>`.
 */
const captioned = (drawing: string, ...keys: string[]): string =>
  `${marker(`${CAPTION}${drawing}`)} -->\n\nData from\n\n${keys.map(key => `- [^${key}] Source ${key}\n`).join('')}`
  + `\n${marker(`${CAPTION}${drawing}`, true)} -->\n\n`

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
    expect(html).toContain('<a href="#footnote-lichtman2025">')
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
      '<div class="tm-caption">\n<p class="tm-caps tm-caption-label">Data from</p>\n<ul class="tm-caps tm-caption-list">\n',
      '<li class="tm-caption-source"><sup class="footnote-ref"><a aria-label="Source 1" href="#footnote-a">1</a>',
      '<a class="footnote-anchor" id="footnote-ref-a"></a></sup><span class="tm-caption-name">Source a</span></li>\n'
    ].join(''))
  })

  it('closes the line before the closing marker, so the line moves with its drawing whole', () => {
    expect(md.render(page)).toContain(`</ul>\n</div>\n${marker(`${CAPTION}map`, true)} -->`)
  })

  it('numbers a listed source and the same entry cited in the prose alike, under one number', () => {
    const html = md.render(page)
    expect(html).toContain('<a aria-label="Source 2" href="#footnote-b">2</a>')
    expect(html).toContain('<a href="#footnote-a">1</a>')
  })

  it('holds a source the line lists in no run, and the same entry cited in the prose in one', () => {
    const html = md.render(page)
    expect(html).toContain('<li class="tm-caption-source"><sup class="footnote-ref">')
    expect(html.match(new RegExp(CITE_RUN, 'gu'))).toHaveLength(1)
  })

  it('sets every caption a page carries', () => {
    expect(md.render(`${captioned('map', 'a')}${captioned('cycle', 'b')}[^a]: A.\n[^b]: B.\n`).match(/<div class="tm-caption">/gu))
      .toHaveLength(2)
  })

  it('leaves a list outside a caption as the page wrote it', () => {
    expect(md.render('- [^a] A\n\n[^a]: A.\n')).toContain(`<li>${RUN}<sup class="footnote-ref"><a href="#footnote-a">1</a>`)
  })
})

describe('holding a run of citations together', () => {
  it('holds the citations a sentence writes one straight after another in one run', () => {
    const html = md.render('All[^a][^b][^c].\n\n[^a]: A.\n[^b]: B.\n[^c]: C.\n')
    expect(html.match(new RegExp(CITE_RUN, 'gu'))).toHaveLength(1)
    expect(html).toContain(`All${RUN}<sup class="footnote-ref">`)
    expect(html).toContain('</sup></span>\u2060</span>.')
  })

  it('holds a lone citation as a run of its own', () => {
    expect(md.render('One[^a].\n\n[^a]: A.\n')).toContain(`One${RUN}<sup class="footnote-ref"><a href="#footnote-a">1</a>`)
  })

  it('opens a run of its own wherever text or a space parts two citations', () => {
    const html = md.render('One[^a], two[^b], and [^a] [^b].\n\n[^a]: A.\n[^b]: B.\n')
    expect(html.match(new RegExp(CITE_RUN, 'gu'))).toHaveLength(4)
  })

  it('holds a citation inside emphasis in a run inside that emphasis', () => {
    expect(md.render('*Cited[^a]*\n\n[^a]: A.\n')).toContain(`<em>Cited${RUN}`)
  })
})
