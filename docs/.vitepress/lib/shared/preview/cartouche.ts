import * as svg                           from '@tidemark/kit/drawing'
import type { CSSProperties, JSXElement } from 'satori/jsx'

import { at, box, mono, ruled } from './elements.ts'
import type { Kit }             from './kit.ts'
import { type Chart, TONES }    from './schemas.ts'

/**
 * The cartouche off Downeast, its box filled with the deep water and ruled
 * twice, holding the edition, the version in the display face's lining
 * figures, a rule, and the address.
 */
export function cartouche(kit: Kit, { cartouche: spec, weight }: Chart): { drawn: string, set: JSXElement } {
  const [x, y, across, down]            = spec.box
  const [opening, label, version, rule] = spec.gaps
  const column: CSSProperties           = {
    alignItems    : 'center',
    flexDirection : 'column',
    height        : down,
    paddingTop    : opening,
    width         : across
  }
  const lining: CSSProperties = {
    color               : TONES.ink,
    fontFamily          : kit.faces.title.family,
    fontFeatureSettings : '"lnum"',
    fontSize            : spec.version,
    lineHeight          : 1,
    marginTop           : label
  }
  const ruling: CSSProperties = {
    background   : TONES.sand,
    height       : 1,
    marginBottom : rule,
    marginTop    : version,
    opacity      : 0.5,
    width        : across - spec.rule * 2
  }

  return {
    drawn : svg.el('rect', { fill: TONES.deep, height: down, width: across, x, y })
          + ruled(spec.box, 0, { 'stroke-opacity': 0.55 })
          + ruled(spec.box, spec.inset, { 'stroke-width': weight }),
    set   : box(
      at(x, y, column),
      mono('EDITION', TONES.sand, spec.label, 0.3),
      box(lining, kit.facts.version),
      box(ruling),
      mono(kit.facts.host, TONES.pale, spec.address, 0.04)
    )
  }
}
