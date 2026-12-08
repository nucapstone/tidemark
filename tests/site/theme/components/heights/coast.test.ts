// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as pass       from '../../../../../docs/.vitepress/lib/shared/heights/pass.ts'
import { PassHeights } from '../../../../../docs/.vitepress/theme/components/heights/heights.tsx'
import { COAST }       from '../../../../../docs/.vitepress/theme/components/heights/places.ts'
import { test }        from '../../../common/harness/mounting.ts'

/**
 * The button over each gauge's pin, west to east.
 */
const seatsOf = (widget: VueWrapper): ReturnType<VueWrapper['findAll']> => widget.findAll('button[aria-label$=", open its pass"]')

/**
 * The short name on the tag the map raises beside one pin.
 */
const tagOf = (widget: VueWrapper): string => widget.get('[data-zoom=map] > span[data-zoom=label]:last-of-type').text()

/**
 * How many rings and pins the map's sheet draws.
 */
const circlesOf = (widget: VueWrapper): number => widget.findAll('[data-zoom=map] svg circle').length

describe('the pins along the coast', () => {
  test.for([
    { from: COAST.length - 2, key: 'ArrowRight', to: COAST.length - 1 },
    { from: COAST.length - 2, key: 'ArrowDown', to: COAST.length - 1 },
    { from: 1, key: 'ArrowLeft', to: 0 },
    { from: 1, key: 'ArrowUp', to: 0 }
  ])('step the focus from pin $from to pin $to on $key, and no further', async ({ from, key, to }) => {
    const widget = mount(PassHeights, { attachTo: document.body })
    const seats  = seatsOf(widget)
    await seats[from]!.trigger('keydown', { key })
    expect(document.activeElement).toBe(seats[to]!.element)
    await seats[to]!.trigger('keydown', { key })
    expect(document.activeElement).toBe(seats[to]!.element)
    widget.unmount()
  })

  test('leave the focus where it stands on a key other than an arrow', async () => {
    const widget = mount(PassHeights, { attachTo: document.body })
    const seat   = seatsOf(widget)[1]!
    ;(seat.element as HTMLButtonElement).focus()
    await seat.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(seat.element)
    widget.unmount()
  })
})

describe('the map a reader points at or focuses', () => {
  test('rings and tags the pin a reader points at, and lets it go on leaving', async () => {
    const widget = mount(PassHeights)
    const held   = COAST.findIndex(one => one.key === pass.PASS.station)
    const other  = COAST.findIndex(one => one.key !== pass.PASS.station)
    const where  = seatsOf(widget)[other]!.attributes('style')!.match(/left: (?<x>[\d.]+)px; top: (?<y>[\d.]+)px/u)!.groups!
    await widget.get('[data-zoom=map]').trigger('pointermove', { clientX: Number(where.x), clientY: Number(where.y) })
    expect([circlesOf(widget), tagOf(widget)]).toStrictEqual([COAST.length + 2, COAST[other]!.short])
    await widget.get('[data-zoom=map]').trigger('pointerleave')
    expect([circlesOf(widget), tagOf(widget)]).toStrictEqual([COAST.length + 1, COAST[held]!.short])
  })

  test('tags the pin the focus lands on, and the held pin once it leaves', async () => {
    const widget = mount(PassHeights)
    const held   = COAST.findIndex(one => one.key === pass.PASS.station)
    const other  = COAST.findIndex(one => one.key !== pass.PASS.station)
    await seatsOf(widget)[other]!.trigger('focus')
    expect(tagOf(widget)).toBe(COAST[other]!.short)
    await seatsOf(widget)[other]!.trigger('blur')
    expect(tagOf(widget)).toBe(COAST[held]!.short)
  })

  test('opens nothing on a press of the map far from every pin', async () => {
    const widget = mount(PassHeights)
    await widget.get('[data-zoom=map]').trigger('click', { clientX: -1000, clientY: -1000, detail: 1 })
    expect(widget.get('[role=group][aria-label^="The pass at"]').attributes('data-open')).toBeUndefined()
  })
})
