import { Window }               from 'happy-dom'
import { describe, expect, it } from 'vitest'

import { FIGURES }         from '../../../../lib/config/figures.ts'
import * as paint          from '../../../../lib/shared/drawing/paint.ts'
import { themedCss }       from '../../../../lib/shared/drawing/sheet.ts'
import * as coast          from '../../../../lib/shared/gauges/map/coast.ts'
import { keyMark, markAt } from '../../../../lib/shared/gauges/map/pins.ts'
import { KEY }             from '../../../../lib/shared/gauges/map/stations.ts'
import { flattened }       from '../../../common/sheet/sheet.ts'

import { WRITTEN, foldedIn } from '../../../common/sheet/written.ts'

/**
 * Every sheet the site serves, the drawings' own rules among them, flattened
 * as one text a page's style element holds.
 */
const SERVED = flattened([await themedCss(), ...WRITTEN.map(sheet => sheet.css)].join('\n'))
/**
 * Every place the site sets a gauge's mark, as the markup it sets it in: the
 * gauge map's plate, the key beside it, a plate a widget draws its places on,
 * and each drawing a page embeds.
 */
const SET = {
  chart   : `<div>${coast.coastChart()}</div>`,
  figures : Object.values(FIGURES).map(({ draw }) => paint.embedded(draw(), '')).join(''),
  keys    : KEY.map(({ mark }) => keyMark(mark)).join(''),
  plate   : `<svg>${KEY.map(({ mark }) => markAt(mark, [0, 0])).join('')}</svg>`
}

describe('the moves the sheets set', () => {
  // The build reads every sheet through lightningcss, which keeps only the transform of such a rule,
  // so a key's name centered by the translate stands half a row below its mark once built.
  it('moves nothing through both a translate and a transform in one rule', () => {
    expect(WRITTEN.flatMap(sheet => foldedIn(sheet.css).map(rule => `${sheet.name}: ${rule}`))).toStrictEqual([])
  })

  it('finds a rule setting a translate beside a transform, at any depth of nesting', () => {
    expect(foldedIn('.a { top: 0; translate: 0 -50%; transform: none; } .b { translate: 1px; } '
                  + '.c { &:hover { transform: none; translate: 2px; } }'))
      .toStrictEqual(['.a', '&:hover'])
  })

  // An attribute turns a mark about a point of its drawing, which a fill-box origin moves to the mark's own
  // middle, so a gauge's mark grown or held that way stands off its seat.
  it.each(Object.entries(SET))('turns no mark of the %s by an attribute a fill-box origin moves', (_, markup) => {
    const { document, getComputedStyle } = new Window()
    document.head.innerHTML = `<style>${SERVED}</style>`
    document.body.innerHTML = markup
    for (const pin of document.querySelectorAll('.tr-gauge')) {
      pin.toggleAttribute('data-open', true)
      pin.classList.add('tr-cycle-held')
    }
    expect([...document.querySelectorAll('[transform]')]
      .filter(one => getComputedStyle(one).transformBox === 'fill-box')
      .map(one => one.outerHTML)).toStrictEqual([])
  })
})
