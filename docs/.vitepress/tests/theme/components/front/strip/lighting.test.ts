// @vitest-environment happy-dom
import { DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }                   from 'vitest'

import * as strip                from '../../../../../lib/shared/front/strip/strip.ts'
import { PAUSES }                from '../../../../../lib/shared/timing.ts'
import { Marquee }               from '../../../../../theme/components/front/strip/marquee.ts'
import { after, focusing, test } from '../../../../common/mounting.ts'

/**
 * The events a finger's touch ends on, where a tap lifts off where it landed
 * and a touch that scrolls the page ends when the browser cancels it.
 */
const ENDINGS = { scrolls: ['pointercancel'], taps: ['pointerup', 'click'] } as const
const PIN     = `.tm-strip-plate [data-entry="place"] .${strip.hook('pin')}`

/**
 * What `selector` finds on the page, where the strip is set.
 */
const found = (selector: string): DOMWrapper<Element> => new DOMWrapper(document.querySelector(selector)!)

/**
 * The entry the strip lights, as the figure names it, beside every tile the key
 * lights with it.
 */
const lit = (): (string | undefined)[] => [
  found('figure').attributes('data-lit'),
  ...[...document.querySelectorAll<HTMLElement>('.tm-key-lit')].map(one => one.dataset.entry)
]

/**
 * A pointer of `kind` crossing onto what `selector` finds, then waiting as long
 * as the strip waits to settle.
 */
const pointing = async (selector: string, kind = 'mouse'): Promise<void> => {
  await found(selector).trigger('pointerover', { pointerType: kind })
  await after(PAUSES.strip)
}

/**
 * The strip on the page itself, where a press anywhere reaches the window.
 */
const placed = (): VueWrapper => mount(Marquee, { attachTo: document.body })

/**
 * The selector of the tile the key sets for `entry`.
 */
const tile = (entry: strip.KeyEntry): string => `.tm-key-tile[data-entry="${entry}"]`

/**
 * A finger landing on what `selector` finds and ending as `finger` says, then
 * leaving the key's caption where it landed inside it, since `pointerleave`
 * never bubbles, and waiting as long as the strip waits to settle. Each event
 * is dispatched as its `trigger` is called, so they reach the strip in order.
 */
const touching = async (selector: string, finger: keyof typeof ENDINGS = 'taps'): Promise<void> => {
  const spot = found(selector)
  await Promise.all(['pointerover', 'pointerdown', ...ENDINGS[finger]].map(type =>
    spot.trigger(type, { pointerType: 'touch' })))
  if (spot.element.closest('figcaption')) {
    await found('figcaption').trigger('pointerleave', { pointerType: 'touch' })
  }
  await after(PAUSES.strip)
}
describe('pointing at the drawing', () => {
  test.each([
    { gesture: 'a mouse points at', reach: pointing },
    { gesture: 'a finger taps',     reach: touching }
  ])('lights nothing where $gesture a mark of the drawing', async ({ reach }) => {
    placed()
    await reach(PIN)
    expect(lit()).toStrictEqual([undefined])
  })
})

describe('lighting an entry with a mouse or a pen that hovers', () => {
  test.each(['mouse', 'pen'])('lights the entry whose tile a %s points at', async kind => {
    placed()
    await pointing(tile('d'), kind)
    expect(lit()).toStrictEqual(['d', 'd'])
  })

  test('keeps an entry lit while the pointer crosses the gap onto the next one', async () => {
    placed()
    await pointing(tile('h'))
    await found('.tm-key-tiles').trigger('pointerover', { pointerType: 'mouse' })
    await after(PAUSES.strip - 1)
    expect(found('figure').attributes('data-lit')).toBe('h')
    await pointing(tile('z'))
    expect(lit()).toStrictEqual(['z', 'z'])
  })

  test('lights the whole drawing a beat after a mouse rests between two tiles', async () => {
    placed()
    await pointing(tile('h'))
    await pointing('.tm-key-tiles')
    expect(lit()).toStrictEqual([undefined])
  })

  test.each(['mouse', 'pen'])('lights the whole drawing a beat after a %s leaves the key', async kind => {
    placed()
    await pointing(tile('pass'), kind)
    await found('figcaption').trigger('pointerleave', { pointerType: kind })
    await after(PAUSES.strip - 1)
    expect(found('figure').attributes('data-lit')).toBe('pass')
    await after(1)
    expect(lit()).toStrictEqual([undefined])
  })
})

describe('lighting an entry with the keyboard', () => {
  test('lights each tile the focus stops at, and lets it go once the focus leaves the key', async () => {
    placed()
    await focusing(tile('h'))
    expect(lit()).toStrictEqual(['h', 'h'])
    await focusing(tile('d'))
    expect(lit()).toStrictEqual(['d', 'd'])
    await focusing()
    expect(lit()).toStrictEqual([undefined])
  })
})

describe('lighting an entry with a finger', () => {
  test('lights nothing where a finger lands on a tile and moves the page', async () => {
    placed()
    await touching(tile('d'), 'scrolls')
    expect(lit()).toStrictEqual([undefined])
  })

  test('keeps the entry a finger taps lit once the finger lifts off its tile', async () => {
    placed()
    await touching(tile('h'))
    expect(lit()).toStrictEqual(['h', 'h'])
  })

  test.each([
    { next: 'h', where: 'the tile it lit' },
    { next: 'z', where: 'another tile'    }
  ] as const)('lights the tile the next tap lands on where that is $where', async ({ next }) => {
    placed()
    await touching(tile('h'))
    await touching(tile(next))
    expect(lit()).toStrictEqual([next, next])
  })

  test('keeps the entry a finger tapped lit where the next press on its tile moves the page', async () => {
    placed()
    await touching(tile('h'))
    await touching(tile('h'), 'scrolls')
    expect(lit()).toStrictEqual(['h', 'h'])
  })

  test.each([
    { press: PIN,             where: 'on the drawing'    },
    { press: '.tm-key-tiles', where: 'between two tiles' },
    { press: tile('z'),       where: 'on another tile'   },
    { press: 'body',          where: 'off the strip'     }
  ])('lets the entry a finger tapped go once the next press lands $where', async ({ press }) => {
    placed()
    await touching(tile('place'))
    await touching(press, 'scrolls')
    expect(lit()).toStrictEqual([undefined])
  })
})
