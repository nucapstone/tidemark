// @vitest-environment happy-dom
import { DURATIONS, PAUSES } from '@tidemark/kit/drawing'
import { describe, expect }  from 'vitest'

import { Stage }               from '../../../../../../docs/.vitepress/lib/shared/front/team/stage.ts'
import { Calling }             from '../../../../../../docs/.vitepress/theme/components/front/team/calling.ts'
import { COUNTS }              from '../../../../../../docs/.vitepress/theme/components/front/team/parties.ts'
import { after, scoped, test } from '../../../../common/harness/mounting.ts'

/**
 * How long a side takes to come out before a pointer resting on one of its
 * parties can hold it.
 */
const SETTLED = DURATIONS.zoom + PAUSES.beat
const STAGE   = new Stage(COUNTS)

/**
 * The roll call as the section sets it up, beside its root and the button of
 * each side on the page, which it lets go once the test ends.
 */
function called(): Calling {
  const calling = scoped(() => new Calling(STAGE))
  const root    = document.createElement('div')
  for (const side of ['authors', 'partners'] as const) {
    const button = document.createElement('button')
    root.append(button)
    calling.openers[side].value = button
  }
  document.body.append(root)
  calling.root.value = root
  return calling
}

/**
 * A click a mouse sends, bubbling up from where it lands.
 */
const click = (): MouseEvent => new MouseEvent('click', { bubbles: true, detail: 1 })

/**
 * Calls the handler `name` from `record` with a pointer event of `kind`.
 */
const pointer = (record: Record<string, unknown>, name: string, kind = 'mouse'): void => {
  sent(record, name, new PointerEvent(name.slice(2).toLowerCase(), { pointerType: kind }))
}

/**
 * `event` as it reaches a handler, carrying `fields`, which a browser sets only
 * while it dispatches the event.
 */
const reaching = <Sent extends Event>(event: Sent, fields: Record<string, unknown>): Sent =>
  Object.defineProperties(event, Object.fromEntries(Object.entries(fields)
    .map(([name, value]) => [name, { value }])))

/**
 * Calls the handler `name` from `record` with `event`.
 */
const sent = (record: Record<string, unknown>, name: string, event?: Event): void => {
  (record[name] as (sent?: Event) => void)(event)
}

/**
 * The roll call with the side of the party at `index` out and settled.
 */
async function settled(index: number): Promise<Calling> {
  const calling = called()
  sent(calling.opener(STAGE.sideOf(index)), 'onClick')
  await after(SETTLED)
  return calling
}

describe('the roll call’s columns', () => {
  test('brings a side out once a mouse has rested on its column for a while', async () => {
    const calling = called()
    pointer(calling.opener('authors'), 'onPointerenter')
    await after(PAUSES.side - 1)
    expect(calling.open.value).toBe('rest')
    await after(1)
    expect([calling.open.value, calling.opener('authors')['aria-expanded']])
      .toStrictEqual(['authors', 'true'])
  })

  test('opens and lights nothing for a mouse crossing a column, or for a finger touching one', async () => {
    const calling = called()
    pointer(calling.opener('authors'), 'onPointerenter')
    pointer(calling.opener('authors'), 'onPointerleave')
    pointer(calling.opener('partners'), 'onPointerenter', 'touch')
    pointer(calling.call(0), 'onPointerenter', 'touch')
    await after(PAUSES.side)
    expect([calling.open.value, calling.lit.value]).toStrictEqual(['rest', null])
  })

  test.for(['onClick', 'onFocus'])('brings a side out at once on %s', name => {
    const calling = called()
    sent(calling.opener('partners'), name)
    expect([calling.from.value, calling.open.value]).toStrictEqual(['rest', 'partners'])
  })

  test('lights a name a mouse rests on with its side, and lets it go a reach after leaving', async () => {
    const calling = called()
    pointer(calling.call(3), 'onPointerenter')
    await after(PAUSES.side)
    expect([calling.open.value, calling.lit.value, calling.said.value, calling.call(3)['data-lit']])
      .toStrictEqual(['partners', 3, '3', ''])
    expect([calling.member(3)['data-lit'], calling.member(4)['data-lit']]).toStrictEqual(['', undefined])
    pointer(calling.call(3), 'onPointerleave')
    pointer(calling.call(4), 'onPointerenter')
    await after(PAUSES.reach)
    expect([calling.lit.value, calling.call(4)['data-lit']]).toStrictEqual([4, ''])
    pointer(calling.call(4), 'onPointerleave')
    await after(PAUSES.reach)
    expect([calling.lit.value, calling.said.value]).toStrictEqual([null, 'rest'])
  })

})

describe('a party under the pointer', () => {
  test('holds a party a mouse rests on for the hold, its moves keeping one wait, landing it later',
    async () => {
      const calling = await settled(1)
      pointer(calling.member(1), 'onPointerenter')
      await after(PAUSES.hold - 1)
      pointer(calling.member(1), 'onPointermove')
      await after(1)
      expect([calling.held.value, calling.member(1)['data-held'], calling.member(1)['data-landed']])
        .toStrictEqual([1, '', undefined])
      pointer(calling.member(1), 'onPointermove')
      await after(PAUSES.land)
      expect([calling.member(1)['data-landed'], calling.said.value]).toStrictEqual(['', '1'])
    })

  test('holds nothing under a pointer resting on a side that is still coming out', async () => {
    const calling = called()
    sent(calling.opener('authors'), 'onClick')
    pointer(calling.member(0), 'onPointerenter')
    await after(SETTLED - 1)
    pointer(calling.member(0), 'onPointermove')
    await after(PAUSES.hold)
    expect(calling.held.value).toBeNull()
    pointer(calling.member(0), 'onPointermove')
    await after(PAUSES.hold)
    expect(calling.held.value).toBe(0)
  })

  test('lets a party go a reach after the pointer leaves, unless it rests on another first', async () => {
    const calling = await settled(3)
    pointer(calling.member(3), 'onPointerenter')
    await after(PAUSES.hold)
    pointer(calling.member(3), 'onPointerleave')
    pointer(calling.member(4), 'onPointerenter')
    await after(PAUSES.reach)
    expect(calling.held.value).toBe(3)
    await after(PAUSES.hold)
    expect(calling.held.value).toBe(4)
    pointer(calling.member(4), 'onPointerleave')
    await after(PAUSES.reach)
    expect(calling.held.value).toBeNull()
  })

})

describe('a party of a side going back', () => {
  test('holds no party of a side gone back under a resting pointer, until it comes out again', async () => {
    const calling = await settled(0)
    pointer(calling.member(0), 'onPointerenter')
    calling.show('partners')
    await after(SETTLED)
    expect(calling.held.value).toBeNull()
    calling.show('authors')
    await after(SETTLED)
    pointer(calling.member(0), 'onPointermove')
    await after(PAUSES.hold)
    expect(calling.held.value).toBe(0)
  })
})

describe('a party a finger touches', () => {
  test('keeps a party held through a finger lifting off it', async () => {
    const calling = await settled(2)
    calling.hold(2)
    pointer(calling.member(2), 'onPointerleave', 'touch')
    pointer(calling.member(2), 'onPointerenter', 'touch')
    await after(PAUSES.reach + PAUSES.hold)
    expect(calling.held.value).toBe(2)
  })

  test('holds a party a finger taps, following none of its links until it shows what each opens', () => {
    const calling = called()
    const link    = document.createElement('a')
    const tap     = (): PointerEvent =>
      reaching(new PointerEvent('click', { cancelable: true, pointerType: 'touch' }), { target: link })
    const first  = tap()
    const second = tap()
    sent(calling.member(1), 'onClick', first)
    sent(calling.member(1), 'onClick', second)
    expect([calling.held.value, first.defaultPrevented, second.defaultPrevented])
      .toStrictEqual([1, true, false])
  })
})

describe('a party a click or the keyboard reaches', () => {
  test('lights the name of the party held, keeping it landed as the focus moves on its marks', async () => {
    const calling = await settled(0)
    calling.hold(0)
    await after(PAUSES.land)
    sent(calling.member(0), 'onFocusin')
    expect([calling.call(0)['data-lit'], calling.member(0)['data-landed']]).toStrictEqual(['', ''])
  })

  test('holds a party the keyboard reaches, and lets it go once the focus leaves it', () => {
    const calling = called()
    const member  = document.createElement('li')
    const link    = document.createElement('a')
    member.append(link)
    sent(calling.member(4), 'onFocusin')
    expect([calling.open.value, calling.held.value]).toStrictEqual(['partners', 4])
    const leaving = (to: Element): FocusEvent =>
      reaching(new FocusEvent('focusout', { relatedTarget: to }), { currentTarget: member })
    sent(calling.member(4), 'onFocusout', leaving(link))
    expect(calling.held.value).toBe(4)
    sent(calling.member(4), 'onFocusout', leaving(document.body))
    expect(calling.held.value).toBeNull()
  })

  test('holds a party a mouse clicks, following the link it clicked', () => {
    const calling = called()
    const pressed = reaching(new PointerEvent('click', { cancelable: true, pointerType: 'mouse' }),
      { target: document.createElement('a') })
    sent(calling.member(0), 'onClick', pressed)
    expect([calling.held.value, pressed.defaultPrevented]).toStrictEqual([0, false])
  })
})

describe('the section folding back', () => {
  test('folds back to the badge alone once a mouse has left the section for the fold', async () => {
    const calling = called()
    calling.show('authors')
    pointer(calling.rooted, 'onPointerleave')
    await after(PAUSES.fold - 1)
    pointer(calling.rooted, 'onPointerenter')
    await after(PAUSES.fold)
    expect(calling.open.value).toBe('authors')
    pointer(calling.rooted, 'onPointerleave', 'touch')
    await after(PAUSES.fold)
    expect(calling.open.value).toBe('authors')
    pointer(calling.rooted, 'onPointerleave')
    await after(PAUSES.fold)
    expect([calling.from.value, calling.open.value, calling.rooted['data-open']])
      .toStrictEqual(['authors', 'rest', 'rest'])
  })

  test('folds back to the badge alone on a click outside the section, and on none inside it', async () => {
    const calling = called()
    calling.show('partners')
    calling.root.value!.firstElementChild!.dispatchEvent(click())
    await after(0)
    expect(calling.open.value).toBe('partners')
    document.body.dispatchEvent(click())
    expect(calling.open.value).toBe('rest')
  })

})

describe('the section’s keys', () => {
  test.for([
    { key: 'ArrowLeft',  open: 'authors' },
    { key: 'ArrowRight', open: 'partners' }
  ] as const)('brings a side out on $key and moves the focus onto its column', ({ key, open }) => {
    const calling = called()
    const press   = new KeyboardEvent('keydown', { cancelable: true, key })
    sent(calling.rooted, 'onKeydown', press)
    expect([calling.open.value, document.activeElement, press.defaultPrevented])
      .toStrictEqual([open, calling.openers[open].value, true])
  })

  test('sets the badge back alone on Escape, focusing the side’s column, passing other keys', () => {
    const calling = called()
    const press   = new KeyboardEvent('keydown', { cancelable: true, key: 'Enter' })
    calling.show('partners')
    sent(calling.rooted, 'onKeydown', new KeyboardEvent('keydown', { key: 'Escape' }))
    sent(calling.rooted, 'onKeydown', press)
    expect([calling.open.value, document.activeElement, press.defaultPrevented])
      .toStrictEqual(['rest', calling.openers.partners.value, false])
  })

})

describe('the section’s state', () => {
  test('lets go the party held or lit whenever a side comes out or goes back', () => {
    const calling = called()
    calling.show('authors')
    calling.hold(1)
    calling.lit.value = 2
    calling.show('authors')
    expect(calling.held.value).toBe(1)
    calling.show('partners')
    expect([calling.from.value, calling.held.value, calling.lit.value, calling.said.value])
      .toStrictEqual(['authors', null, null, 'rest'])
  })
})
