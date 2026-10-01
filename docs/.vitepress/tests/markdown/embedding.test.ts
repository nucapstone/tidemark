import { describe, expect, it } from 'vitest'

import { embedDrawings } from '../../lib/markdown/embedding.ts'
import { PLATE_MARK }    from '../../lib/shared/drawing/paint.ts'
import * as markup       from '../common/markup.ts'
import { renderer }      from '../common/renderer.ts'

const md = await renderer(embedDrawings)

const imaged = (src: string, alt: string): (string | undefined)[] => {
  const image = root(src, alt)
  return [image.tag, markup.attributeOf(image, 'src'), markup.attributeOf(image, 'alt')]
}

const render = (src: string, alt: string): string => md.renderInline(`![${alt}](${src})`)

const root = (src: string, alt: string): markup.Held['node'] =>
  markup.elementsIn(render(src, alt))[0]!.node

describe('drawing each figure into the page that embeds it', () => {
  it('draws the figure itself where a page names one', () => {
    const drawn = root('../figures/error_gauge.svg', 'The gauge and its cone')
    expect(drawn.tag).toBe('svg')
    expect(markup.classesOf(drawn)).toStrictEqual([PLATE_MARK, 'tr'])
  })

  it('gives the drawing the words the page wrote for it', () => {
    const drawn = root('../figures/error_water.svg', 'The water between the readings')
    expect(markup.attributeOf(drawn, 'aria-label')).toBe('The water between the readings')
  })

  it('lays the paper the drawing sits on inside the plate, and trims it to that paper', () => {
    const drawn = render('../figures/error_height.svg', 'The height it was installed at')
    expect(markup.nested(drawn, PLATE_MARK, 'tr-paper')).toBe(true)
    expect(markup.elementsIn(drawn).map(one => markup.attributeOf(one.node, 'clip-path')))
      .toContain('url(#tr-paper)')
  })

  it('carries no stylesheet of its own, since the site serves the one that paints it', () => {
    const drawn = render('../figures/error_sources.svg', 'All four sources')
    expect(markup.elementsIn(drawn).map(one => one.node.tag)).not.toContain('style')
  })

  it('sets no width or height, so the theme sizes it to the page’s text column', () => {
    const drawn = root('../figures/measurement_sum.svg', 'The three lengths')
    expect([markup.attributeOf(drawn, 'width'), markup.attributeOf(drawn, 'height')])
      .toStrictEqual([undefined, undefined])
  })

  it('keeps the drawing its own label where the page supplies none', () => {
    expect(markup.attributeOf(root('../figures/error_gauge.svg', ''), 'aria-label'))
      .toContain('A satellite images')
  })

  it('leaves an image naming no drawing to the rule it wrapped', () => {
    expect(imaged('../assets/title.svg', 'tidemark'))
      .toStrictEqual(['img', '../assets/title.svg', 'tidemark'])
  })

  it('leaves an image carrying no source at all to the rule it wrapped', () => {
    expect(imaged('', '')).toStrictEqual(['img', '', ''])
  })
})

describe('leaving a drawing to the widget that opens on it', () => {
  const PAGE = 'methods/schedule.md'
  const page = (image: string, relativePath = PAGE): string =>
    md.render(`Before it.\n\n${image}\n\nAfter it.`, { relativePath })

  const IMAGE = '![The whole network](../figures/network_map.svg)'

  it('drops the paragraph holding its image on the page placing the widget, keeping the words around it', () => {
    expect(page(IMAGE)).toBe('<p>Before it.</p>\n<p>After it.</p>\n')
  })

  it('draws it as any figure on a page placing no widget that opens on it', () => {
    expect(page(IMAGE, 'index.md')).toContain(`class="${PLATE_MARK} tr"`)
  })

  it('keeps a paragraph whose image shares it with words', () => {
    expect(page('See ![the whole network](../figures/network_map.svg)')).toContain(`class="${PLATE_MARK} tr"`)
  })
})
