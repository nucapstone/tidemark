import { Window }               from 'happy-dom'
import { describe, expect, it } from 'vitest'

import { FIGURES }         from '../../../../../docs/.vitepress/lib/config/figures.ts'
import { embedded, of }    from '../../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import * as coast          from '../../../../../docs/.vitepress/lib/shared/gauges/map/coast.ts'
import { keyMark, markAt } from '../../../../../docs/.vitepress/lib/shared/gauges/map/pins.ts'
import * as gauges         from '../../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import * as markup         from '../../../common/harness/markup.ts'
import { staticData }      from '../../../common/sandbox/built.ts'
import { SERVED }          from '../../../common/sheet/written.ts'

const shape = (mark: gauges.Mark): string => markup.elementsIn(keyMark(mark))
  .map(({ node }) => [
    markup.attributeOf(node, 'd'), markup.attributeOf(node, 'r'), markup.classesOf(node).includes(of('turned'))
  ].join(''))
  .join(' ')

/**
 * Every place the site sets a gauge's mark, as the markup it sets it in: the
 * gauge map's plate, the key beside it, a plate a widget draws its places on,
 * and each drawing a page embeds.
 */
const SET = {
  chart   : `<div>${coast.coastChart()}</div>`,
  figures : Object.values(FIGURES).map(({ draw }) => embedded(draw(), '')).join(''),
  keys    : gauges.KEY.map(({ mark }) => keyMark(mark)).join(''),
  plate   : `<svg>${gauges.KEY.map(({ mark }) => markAt(mark, [0, 0])).join('')}</svg>`
}

describe('the glyph the key draws for each mark', () => {
  it('draws the key its removed mark the same way the map draws the gauge', () => {
    expect(keyMark('retired')).toContain('data-retired=""')
    expect(keyMark('anchor')).not.toContain('data-retired')
  })

  it('reaches the palette, its roles, and the stations alone, never the coastline, so the glyph loads without the map', () => {
    expect(staticData('lib/shared/gauges/map/pins.ts')).toStrictEqual(['palette.json', 'roles.json', 'stations.json'])
  })

  it('gives every mark the key names a shape of its own, so the three read apart', () => {
    expect(new Set(gauges.KEY.map(one => shape(one.mark))).size).toBe(gauges.KEY.length)
  })
})

describe('the marks a sheet turns', () => {
  // An attribute turns a mark about a point of its drawing, which a fill-box origin moves to the mark's own
  // middle, so a gauge's mark grown or held that way stands off its seat.
  it.each(Object.entries(SET))('turns no mark of the %s by an attribute a fill-box origin moves', (_, drawn) => {
    const { document, getComputedStyle } = new Window()
    document.head.innerHTML = `<style>${SERVED}</style>`
    document.body.innerHTML = drawn
    for (const pin of document.querySelectorAll('.tr-gauge')) {
      pin.toggleAttribute('data-open', true)
      pin.classList.add('tr-cycle-held')
    }
    expect([...document.querySelectorAll('[transform]')]
      .filter(one => getComputedStyle(one).transformBox === 'fill-box')
      .map(one => one.outerHTML)).toStrictEqual([])
  })
})
