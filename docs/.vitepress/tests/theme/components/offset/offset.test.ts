// @vitest-environment happy-dom
import { DURATIONS, PAUSES }      from '@tidemark/kit/drawing'
import { type VueWrapper, mount }  from '@vue/test-utils'
import { describe, expect }        from 'vitest'
import { type VNode, h }           from 'vue'

import * as parts     from '../../../../lib/shared/offset/parts.ts'
import { WAITS }      from '../../../../lib/shared/offset/plays.ts'
import { NavdOffset } from '../../../../theme/components/offset/offset.tsx'
import { after, asking, holding, seeing, test } from '../../../common/harness/mounting.ts'

/**
 * The key of each part a reader points at.
 */
const KEYS = parts.PARTS.map(part => part.key)
/**
 * How long the motion takes from the drawing coming into view to its last
 * step.
 */
const PLAYED = WAITS.reduce((sum, wait) => sum + wait, 0)
/**
 * The sentence the card reads out until a reader reaches a part.
 */
const RESTING = expect.stringContaining('Point at a part')
/**
 * What the card reads out for VDatum's band.
 */
const VDATUM = parts.PARTS.find(part => part.key === 'vdatum')!.says

/**
 * The region's own words, the table of the offsets.
 */
const WORDS = (): VNode[] => [h('table', 'every offset')]

/**
 * A pointer resting on the part keyed `key`.
 */
const aim = async (drawing: VueWrapper, key: string): Promise<void> => {
  await drawing.get(`[data-part="${key}"]`).trigger('pointerover')
}

/**
 * The keys of the parts the drawing sets back, each once.
 */
const dimmed = (drawing: VueWrapper): string[] =>
  [...new Set(drawing.findAll('[data-part][data-dim]').map(part => part.attributes('data-part')!))]

/**
 * The steps the drawing still holds its parts back from, each once.
 */
const held = (drawing: VueWrapper): number[] =>
  [...new Set(drawing.findAll('[data-ahead]').map(part => Number(part.attributes('data-step'))))].toSorted()

/**
 * The drawing on the page over the region's words.
 */
const placed = (): VueWrapper => mount(NavdOffset, { attachTo: document.body, slots: { default: WORDS } })

/**
 * How many words of the part keyed `key` the wide layout shows.
 */
const revealing = (drawing: VueWrapper, key: string): number =>
  drawing.findAll(`.\\@max-460\\:hidden [data-reveal="${key}"][data-shown]`).length

/**
 * The sentence the card reads out.
 */
const showing = (drawing: VueWrapper): string => drawing.get('.tm-stack-now').text()

describe('the NAVD 88 Offset’s drawing', () => {
  test('draws both its layouts, every part once in each', () => {
    expect(placed().findAll('[data-part]').map(part => part.attributes('data-part')).toSorted())
      .toStrictEqual([...KEYS, ...KEYS].toSorted())
  })

  test('keeps the region’s table folded shut beneath the drawing', () => {
    expect(placed().get('details table').text()).toBe('every offset')
  })

  test('rests with no part set back and the card saying how to read the drawing', () => {
    const drawing = placed()
    expect([dimmed(drawing), showing(drawing)]).toStrictEqual([[], RESTING])
  })

  test('leads with its sentence over the drawing', () => {
    expect(placed().get('figure > p').text()).toBe(parts.LEAD)
  })
})

describe('a reader pointing at the drawing', () => {
  test.for(KEYS)('reads out the %s a pointer rests on, setting every other part back', async key => {
    const drawing = placed()
    await aim(drawing, key)
    await after(PAUSES.hold)
    expect([showing(drawing), dimmed(drawing)]).toStrictEqual([
      parts.PARTS.find(part => part.key === key)!.says,
      KEYS.filter(other => other !== key)
    ])
  })

  test('reads out a part the focus reaches at once', async () => {
    const drawing = placed()
    await drawing.get('[data-part="vdatum"]').trigger('focusin')
    expect(showing(drawing)).toBe(VDATUM)
  })

  test('keeps the part a reader presses, marking it pressed', async () => {
    const drawing = placed()
    await drawing.get('[data-part="vdatum"]').trigger('click')
    expect([showing(drawing), drawing.get('[data-part="vdatum"]').attributes('aria-pressed')])
      .toStrictEqual([VDATUM, 'true'])
  })
})

describe('a pointer moving across the drawing', () => {
  test('moves nothing while a pointer crosses a part on its way elsewhere', async () => {
    const drawing = placed()
    await aim(drawing, 'offset')
    await after(PAUSES.hold - 1)
    await drawing.get('.select-none').trigger('pointerleave')
    await after(PAUSES.hold)
    expect([dimmed(drawing), showing(drawing)]).toStrictEqual([[], RESTING])
  })

  test('lets the part go a beat after the pointer leaves the drawing', async () => {
    const drawing = placed()
    await aim(drawing, 'offset')
    await after(PAUSES.hold)
    await drawing.get('.select-none').trigger('pointerleave')
    await after(PAUSES.reach)
    expect(dimmed(drawing)).toStrictEqual([])
  })

  test('keeps the part waiting while a pointer moves on within it', async () => {
    const drawing = placed()
    await aim(drawing, 'offset')
    await after(PAUSES.hold - 1)
    await aim(drawing, 'offset')
    await after(1)
    expect(dimmed(drawing)).toStrictEqual(KEYS.filter(other => other !== 'offset'))
  })

  test('lets the part go once the pointer moves onto the drawing’s ground', async () => {
    const drawing = placed()
    await aim(drawing, 'offset')
    await after(PAUSES.hold)
    await drawing.get('svg').trigger('pointerover')
    await after(PAUSES.reach)
    expect([dimmed(drawing), showing(drawing)]).toStrictEqual([[], RESTING])
  })
})

describe('a reader pressing a key on the drawing', () => {
  test.for([['Enter'], [' ']])('picks the focused part on a press of %j', async ([key]) => {
    const drawing = placed()
    await drawing.get('[data-part="vdatum"]').trigger('keydown', { key })
    expect([showing(drawing), drawing.get('[data-part="vdatum"]').attributes('aria-pressed')])
      .toStrictEqual([VDATUM, 'true'])
  })

  test('picks nothing on a press of any other key', async () => {
    const drawing = placed()
    await drawing.get('[data-part="vdatum"]').trigger('keydown', { key: 'a' })
    expect(showing(drawing)).toStrictEqual(RESTING)
  })

  test('plays again on Enter while the focus is on the reading', async () => {
    const seen    = seeing()
    const drawing = placed()
    await seen(true)
    await after(PLAYED)
    await drawing.get(`[data-part="${parts.REPLAY.key}"]`).trigger('keydown', { key: 'Enter' })
    expect(held(drawing)).toStrictEqual([1, 2, 3, 4])
  })
})

describe('the reading carried onto NAVD 88', () => {
  test('holds every step back until the drawing comes into view', async () => {
    const seen    = seeing()
    const drawing = placed()
    await after(PAUSES.land + DURATIONS.travel)
    const before = held(drawing)
    await seen(true)
    await after(PAUSES.land)
    expect([before, held(drawing)]).toStrictEqual([[1, 2, 3, 4], [2, 3, 4]])
  })

  test('plays through every step once in view', async () => {
    const seen    = seeing()
    const drawing = placed()
    await seen(true)
    await after(PLAYED)
    expect(held(drawing)).toStrictEqual([])
  })

  test('lifts the water from the gauge’s datum and lets it rise into place', async () => {
    const seen    = seeing()
    const drawing = placed()
    const water   = (): string => (drawing.get('[data-lift]').element as SVGElement).style.transform
    await after(0)
    const before  = water()
    await seen(true)
    await after(PAUSES.land)
    expect([before, water()]).toStrictEqual(['translateY(90px)', ''])
  })
})

describe('the reading played again or held', () => {
  test('plays again from its first step on a press of the reading', async () => {
    const seen    = seeing()
    const drawing = placed()
    await seen(true)
    await after(PLAYED)
    await drawing.get(`[data-part="${parts.REPLAY.key}"]`).trigger('click')
    expect([held(drawing), showing(drawing)])
      .toStrictEqual([[1, 2, 3, 4], parts.PARTS.find(part => part.key === parts.REPLAY.key)!.says])
  })

  test('tells a reader at rest which press plays the drawing again', () => {
    expect(showing(placed())).toContain(parts.REPLAY.says)
  })

  test('moves nothing on a press of any other part', async () => {
    const seen    = seeing()
    const drawing = placed()
    await seen(true)
    await after(PLAYED)
    await drawing.get('[data-part="offset"]').trigger('click')
    expect(held(drawing)).toStrictEqual([])
  })

  test('rests still for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const seen    = seeing()
    const drawing = placed()
    await seen(true)
    await drawing.get(`[data-part="${parts.REPLAY.key}"]`).trigger('click')
    expect(held(drawing)).toStrictEqual([])
  })

  test('lands on its last step once the site’s drawings are paused mid-play', async () => {
    const seen    = seeing()
    const drawing = placed()
    await seen(true)
    await after(PAUSES.land)
    await holding()
    expect(held(drawing)).toStrictEqual([])
  })
})

describe('the words a held part reveals', () => {
  test.for(['navd', 'tidal'])('brings in what %s is and who sets it a line at a time', async key => {
    const drawing = placed()
    await aim(drawing, key)
    await after(PAUSES.hold)
    const first = revealing(drawing, key)
    await after(PAUSES.tile)
    expect([first, revealing(drawing, key)]).toStrictEqual([1, 2])
  })

  test('lights the held part’s chip and lets every word go once the reader lets go', async () => {
    const drawing = placed()
    await aim(drawing, 'tidal')
    await after(PAUSES.hold + PAUSES.tile)
    const lit = drawing.findAll('[data-part][data-lit]').map(part => part.attributes('data-part'))
    await drawing.get('.select-none').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([lit, revealing(drawing, 'tidal'), drawing.findAll('[data-lit]')])
      .toStrictEqual([['tidal', 'tidal'], 0, []])
  })

  test('reveals nothing for a part that leaves no words off', async () => {
    const drawing = placed()
    await aim(drawing, 'mark')
    await after(PAUSES.hold + PAUSES.tile)
    expect(drawing.findAll('[data-shown]')).toStrictEqual([])
  })
})
