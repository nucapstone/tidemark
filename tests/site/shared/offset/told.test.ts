import { describe, expect, it } from 'vitest'

import { PARTS }              from '../../../../docs/.vitepress/lib/shared/offset/parts.ts'
import { type Layout, RUNGS } from '../../../../docs/.vitepress/lib/shared/offset/rungs.ts'
import { MARKED, meters }     from '../../../../docs/.vitepress/lib/shared/offset/schemas.ts'
import { Told }               from '../../../../docs/.vitepress/lib/shared/offset/told.ts'
import * as markup            from '../../common/harness/markup.ts'

const LAYOUTS = ['narrow', 'wide'] as const

/**
 * The drawing at each layout, parsed once for every case that reads it.
 */
const HELD = {
  narrow : markup.elementsIn(new Told('narrow').drawn),
  wide   : markup.elementsIn(new Told('wide').drawn)
}

/**
 * The words the drawing at `layout` reveals while a reader holds the part
 * keyed `key`, in the order they come in.
 */
const revealed = (layout: Layout, key: string): string[] => HELD[layout]
  .filter(one => markup.attributeOf(one.node, 'data-reveal') === key)
  .flatMap(one => markup.wordsIn(HELD[layout], one.node, 'text'))

/**
 * What each rectangle drawn inside the part keyed `key` at `layout` writes
 * under the attribute `named`, in the order the markup sets them.
 */
const rectsIn = (layout: Layout, key: string, named: string): string[] => HELD[layout]
  .filter(one => one.node.tag === 'rect')
  .filter(one => one.above.some(node => markup.attributeOf(node, 'data-part') === key))
  .map(one => markup.attributeOf(one.node, named) ?? '')

/**
 * The values every element of the drawing at `layout` writes under the
 * attribute `named`, in the order the markup sets them.
 */
const valuesOf = (layout: Layout, named: string): string[] =>
  HELD[layout].flatMap(one => markup.attributeOf(one.node, named) ?? [])

/**
 * The words the drawing at `layout` sets on its plate, one entry per text
 * element.
 */
const words = (layout: Layout): string[] => markup.wordsIn(HELD[layout], HELD[layout][0]!.node, 'text')

describe.each(LAYOUTS)('the NAVD 88 Offset’s drawing at its %s layout', layout => {
  it('draws every part a reader points at, in the order the card reads them', () => {
    expect(valuesOf(layout, 'data-part')).toStrictEqual(PARTS.map(part => part.key))
  })

  it('sets the offset the catalog keeps, and one meter on the gauge carried onto NAVD 88', () => {
    const values = [meters(MARKED.offset.meters), meters(1 + MARKED.offset.meters)]
    expect(values.filter(value => !words(layout).includes(value))).toStrictEqual([])
  })

  it('names both datums, the bench mark, and VDatum on chips', () => {
    const names = [MARKED.mark, 'NAVD 88', 'Mean lower low water', 'VDatum']
    expect(names.filter(name => !words(layout).includes(name))).toStrictEqual([])
  })

  it('marks a part of each of the motion’s four steps', () => {
    expect([...new Set(valuesOf(layout, 'data-step'))].toSorted()).toStrictEqual(['1', '2', '3', '4'])
  })

  it('lifts the water a meter of the drawing’s scale onto the reading', () => {
    expect(valuesOf(layout, 'data-lift')).toStrictEqual([String(RUNGS[layout].scale)])
  })

  it('reveals what each datum is and who sets it in two lines, the tidal datum naming its epoch', () => {
    const [navd, tidal] = [revealed(layout, 'navd'), revealed(layout, 'tidal')]
    expect([navd.length, tidal.length, tidal.join(' ')])
      .toStrictEqual([2, 2, expect.stringContaining(MARKED.epoch)])
  })

  it('draws VDatum’s band on the ground its chip takes, as tall as twice VDatum’s uncertainty', () => {
    const classes = rectsIn(layout, 'vdatum', 'class')
    const tall    = 2 * MARKED.vdatum!.sigma * RUNGS[layout].scale
    expect([classes.slice(0, 3), rectsIn(layout, 'vdatum', 'height').slice(0, 3).map(Number)]).toStrictEqual([
      classes.slice(3),
      [expect.closeTo(tall, 1), expect.closeTo(tall, 1), expect.closeTo(tall, 1)]
    ])
  })

  it.each(['mark', 'offset', 'vdatum', 'reading'])('reveals nothing for the %s', key => {
    expect(revealed(layout, key)).toStrictEqual([])
  })
})
