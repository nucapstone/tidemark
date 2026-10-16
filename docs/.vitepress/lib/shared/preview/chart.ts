import type { CSSProperties, JSXElement } from 'satori/jsx'

import title                          from '../../rendered/title.json' with { type: 'json' }
import { TAGLINE }                    from '../site/constants.ts'
import { cartouche }                  from './cartouche.ts'
import { at, box, card, mark }        from './elements.ts'
import type { Kit }                   from './kit.ts'
import { Plot }                       from './plot.ts'
import { type Chart, PREVIEW, TONES } from './schemas.ts'

/**
 * The base card, the whole Maine coast as a nautical chart with every gauge
 * the catalog carries, the wordmark and the tagline lettered across the open
 * Gulf, and the edition boxed off Downeast. The wordmark sets the title in the
 * card's own tones on the chart's water, its monogram risen inside its halo
 * above its shimmer, and leaves out the strip of night the title's file
 * stands it on.
 *
 * Args:
 *   kit  : The faces, the marks, and the edition the card is drawn from.
 *   spec : Where each part of the chart stands.
 */
export function baseCard(kit: Kit, spec: Chart = PREVIEW.chart): JSXElement {
  const plot        = new Plot(spec)
  const edition     = cartouche(kit, spec)
  const wordmark    = kit.marks['docs/assets/title.svg']
  const [left, top] = spec.wordmark
  const scale       = spec.ink / title.ink.wide
  const bottom      = top + (title.view[1]! - title.ink.y0) * scale
  const under       = bottom + spec.tagline.under
  const said        = kit.faces.text.width(TAGLINE, spec.tagline.size)
  const { clear }   = spec
  const lettering   = [
    [left - clear, top - clear, spec.ink + clear * 2, bottom - top + clear * 2],
    [left - clear, under - clear, said + clear * 2, spec.tagline.size + clear * 2]
  ] as const
  const fills = {
    g : 'none',
    h : TONES.pale,
    k : 'none',
    m : TONES.pale,
    n : 'none',
    o : TONES.pale,
    r : TONES.pale,
    w : TONES.ink
  }
  const tagline: CSSProperties = {
    color      : TONES.sand,
    fontFamily : kit.faces.text.family,
    fontSize   : spec.tagline.size,
    lineHeight : 1
  }

  return card(
    [plot.water, plot.graticule(lettering), ...plot.crosses, edition.drawn, plot.neatline],
    TONES.land,
    mark(wordmark, fills, wordmark.across * scale, at(left - title.ink.x0 * scale, top - title.ink.y0 * scale)),
    box(at(left + spec.tagline.indent, under, tagline), TAGLINE),
    edition.set,
    ...plot.labels
  )
}
