// @vitest-environment happy-dom
import { PAUSES }           from '@tidemark/kit/drawing'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { Holding }               from '../../../../../../docs/.vitepress/theme/components/schedule/lattice/holding.ts'
import { AnchorLattice }         from '../../../../../../docs/.vitepress/theme/components/schedule/lattice/lattice.tsx'
import * as net                  from '../../../../../../docs/.vitepress/lib/shared/schedule/reach.ts'
import type { Place }            from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { after, resizing, test } from '../../../../common/harness/mounting.ts'

/** The lattice on the page, its pass columns ahead of its place rows. */
function shown() {
  const widget  = mount(AnchorLattice, { attachTo: document.body })
  const marks   = widget.findAll('g[role=button]')
  return { columns: marks.slice(0, net.NUMBERS.length), rows: marks.slice(net.NUMBERS.length), widget }
}

/** The name beneath the drawing. */
const named = (widget: ReturnType<typeof mount>): string => widget.find('figure > div span, figure > div p').text()

describe('the lattice held', () => {
  test('opens on a target one pass number alone covers, its row lit', () => {
    const { widget } = shown()
    expect([named(widget), widget.find('.veil-apricot-shown\\/18').exists()]).toStrictEqual([`${net.OPENING.title}, one pass number alone`, true])
  })

  test('lights a pass’s column, and the dots it covers, once it is pressed', async () => {
    const { columns, widget } = shown()
    await columns[0]!.trigger('click')
    expect([named(widget), columns[0]!.attributes('aria-pressed'), widget.findAll('.fill-toronto-shown, .fill-celadon-shown').length > 0])
      .toStrictEqual([`Pass ${net.NUMBERS[0]}`, 'true', true])
  })

  test('lights an anchor’s passes and the anchors one shared pass away while a pointer rests on its row', async () => {
    const { rows, widget } = shown()
    const anchor = rows.find(row => row.attributes('aria-label')!.startsWith(net.ANCHORS[0]!.name))!
    await anchor.trigger('pointerenter')
    const held = [named(widget).startsWith(net.ANCHORS[0]!.title), widget.findAll('.fill-apricot-shown').length > 0]
    await anchor.trigger('pointerleave')
    await after(PAUSES.reach)
    expect([held, named(widget)]).toStrictEqual([[true, true], `${net.OPENING.title}, one pass number alone`])
  })

  test('marks the anchors one shared pass further than the held place’s own', async () => {
    const { rows, widget } = shown()
    const place = [...net.ANCHORS, ...net.TARGETS].find(one => net.reachedOf(one).far.length > 0)!
    await rows.find(row => row.attributes('aria-label')!.startsWith(place.name))!.trigger('click')
    expect(widget.find('.dash-dotted.fill-raised').exists()).toBe(true)
  })
})

/** The place of a name, anchor or target. */
const place = (name: string): Place => [...net.ANCHORS, ...net.TARGETS].find(one => one.name === name)!

describe('a dot in a pass’s column', () => {
  test('draws an anchor as an anchor and a target as a target on a held target’s pass', () => {
    const holding = new Holding()
    holding.reach.picked.value = place('Kennebunkport').station
    expect([holding.dotOf(place('Portland'), 270), holding.dotOf(place('Scarborough River'), 270)]).toStrictEqual(['anchor', 'on'])
  })
})

describe('the lattice at each width', () => {
  test('turns the pass numbers on their side and shortens the names on a phone', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(342)
    const narrow = [widget.find('text[transform]').exists(), widget.find('figure > div').classes('h-140')]
    await resize(688)
    expect([narrow, widget.find('text[transform]').exists()]).toStrictEqual([[true, true], false])
  })
})
