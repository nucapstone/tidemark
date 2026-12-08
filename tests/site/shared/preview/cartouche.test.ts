import { describe, expect, it } from 'vitest'

import { cartouche }            from '../../../../docs/.vitepress/lib/shared/preview/cartouche.ts'
import { PREVIEW }              from '../../../../docs/.vitepress/lib/shared/preview/schemas.ts'
import * as markup              from '../../common/harness/markup.ts'
import { KIT, setting, worded } from '../../common/preview/preview.ts'

const SPEC = PREVIEW.chart

describe('the cartouche', () => {
  const { drawn, set } = cartouche(KIT, SPEC)

  it('boxes the edition, the version the manifest declares, and the host', () => {
    expect(worded(set)).toStrictEqual(['EDITION', KIT.facts.version, KIT.facts.host])
  })

  it('sets the version in the display face’s lining figures', () => {
    expect(setting(set, KIT.facts.version).props.style).toMatchObject({
      fontFamily          : KIT.faces.title.family,
      fontFeatureSettings : '"lnum"'
    })
  })

  it('rules its box twice, the inner rule its inset inside the outer', () => {
    const rules = markup.elementsIn(drawn).filter(({ node }) => markup.attributeOf(node, 'fill') === 'none')
    expect(rules.map(({ node }) => markup.placed(node, 'x')[0]! - SPEC.cartouche.box[0]))
      .toStrictEqual([0, SPEC.cartouche.inset])
  })
})
