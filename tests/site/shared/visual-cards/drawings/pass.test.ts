import { describe, expect, it, vi } from 'vitest'

import * as data                   from '../../../../../docs/.vitepress/lib/shared/data/products.ts'
import { products, search, swath } from '../../../../../docs/.vitepress/lib/shared/visual-cards/drawings/pass.ts'
import { contextOf }               from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/kit.ts'
import { KIT }                     from '../../../common/preview/preview.ts'

describe('the swath’s card', () => {
  it('sets the pass most gauges share, and how many read its shape', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    swath([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content)).toStrictEqual(expect.arrayContaining(['313', 'One pass, one shape', '16 gauges read it']))
  })

  it('ends the shape’s edge on the error at each outer edge, 150 pixels to one unit off the water at 212', () => {
    const edges = swath([0, 0, 800, 600], contextOf(KIT)).match(/<path[^>]*stroke-width="2\.4"[^>]*>/gu)!.join('')
    expect(edges).toContain('20 317')
    expect(edges).toContain('780 219.5')
  })
})

describe('the window’s card', () => {
  it('sets the positions read to find the window against those across the pass', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    search([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content)).toStrictEqual(expect.arrayContaining([
      'About 0.2 MB',
      'Read to find pass 285’s window',
      'Against about 2.3 MB across the whole pass',
      'Positions read',
      'Positions across the pass'
    ]))
  })

  it('fills the foot’s bar to 0.2 of the 2.3 MB across the pass', () => {
    const context = contextOf(KIT)
    const bars    = search([0, 0, 800, 600], context).match(/<rect[^>]*height="26"[^>]*>/gu)!
    expect(bars.map(bar => /width="([\d.]+)"/u.exec(bar)![1])).toStrictEqual(['800', '69.57'])
  })

  it('boxes the window rather than the run, 164 km of the 410 drawn', () => {
    const drawn = search([0, 0, 800, 600], contextOf(KIT))
    expect(drawn).toMatch(/<rect[^>]*stroke-width="2\.4"[^>]*width="320"|<rect[^>]*width="320"[^>]*stroke-width="2\.4"/u)
  })

  it('circles each gauge at 52 km, not at the reach', () => {
    const clip = search([0, 0, 800, 600], contextOf(KIT)).match(/<clipPath.*?<\/clipPath>/u)![0]
    expect(new Set(clip.match(/ r="[\d.]+"/gu))).toStrictEqual(new Set([' r="101.5"']))
  })
})

describe('the products’ card', () => {
  it('names the pass, the product it draws, and the gauge it is drawn about', () => {
    const context = contextOf(KIT)
    const words   = vi.spyOn(context.letters, 'words')
    products([0, 0, 800, 600], context)
    expect(words.mock.calls.map(([content]) => content)).toStrictEqual(expect.arrayContaining([
      data.named(data.GAUGE), `Pass ${data.NUMBER} as ${data.OPENS.name} holds it`, '7 km across'
    ]))
  })

  it('rings each Level 2 sample holding no Level 3 value, and dots each Level 3 sample in view', () => {
    const frame  = { km: 7, tall: 500, wide: 800 }
    const radius = data.radiusOf(data.OPENS.grid, frame)
    const dots   = data.inFrame(data.OPENS, frame).filter(({ at }) => data.isClear(at, radius, frame))
    const rings  = data.loneIn(frame)
    const drawn  = products([0, 0, 800, 600], contextOf(KIT))
    expect(drawn.match(/<circle/gu)).toHaveLength(dots.length + rings.length + 2)
  })
})
