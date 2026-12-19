// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h, nextTick }          from 'vue'

import * as calendar                               from '../../../../../../docs/.vitepress/lib/shared/schedule/calendar.ts'
import * as dates                                  from '../../../../../../docs/.vitepress/lib/shared/common/dates.ts'
import * as schedule                               from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { Calendar }                                from '../../../../../../docs/.vitepress/theme/components/schedule/calendar/calendar.tsx'
import { SpanStrip }                               from '../../../../../../docs/.vitepress/theme/components/schedule/calendar/strip.tsx'
import { stepOn }                                  from '../../../../common/harness/controls.ts'
import { after, asking, frames, overfineOn, test } from '../../../../common/harness/mounting.ts'

const STONINGTON = schedule.PLACES.find(place => place.name.startsWith('Stonington'))!

/**
 * Moves the stopped clock `milliseconds` on and draws one frame, so a glide the
 * calendar started reaches wherever that much time takes it.
 */
async function glided(milliseconds: number): Promise<void> {
  await after(milliseconds)
  frames(1 / 60)
  await nextTick()
}

/**
 * The calendar on the page over a table standing for its region, beside ways
 * to read its well and the looks it draws, and to reach its axis's chips.
 */
function shown() {
  const widget = mount(Calendar, {
    attachTo : document.body,
    slots    : { default: () => [h('table', 'every look')] }
  })
  return {
    chip  : (pass: number) => widget.find(`button[aria-label^="Pass ${pass},"]`),
    looks : () => widget.findAll('button[data-pass]'),
    well  : () => widget.find('[data-well]').text(),
    widget
  }
}

describe('the calendar at rest', () => {
  test('opens on the place the tuning names, counting its pass numbers', () => {
    const { widget } = shown()
    expect(widget.find('.tm-menu-title').text()).toBe(calendar.START.title)
    expect(widget.find('[data-stat]').text())
      .toBe(`${calendar.START.numbers.length} looks every 21 days`)
  })

  test('draws every day of its weeks, and a circle for each look that falls in them', () => {
    const { looks, widget } = shown()
    const opening           = calendar.sundayOf(calendar.homeOf(calendar.START) + dates.DAY)
    const drawn             = calendar.weeksFrom(opening).flatMap(week => week.days)
    const days              = new Set(drawn.map(day => day.key))
    const inside            = calendar.START.looks.filter(look => days.has(schedule.dayOf(look.time)))
    expect(widget.findAll('[data-day]')).toHaveLength(drawn.length)
    expect(looks()).toHaveLength(inside.length)
    expect(widget.findAll('[data-missed]').length).toBeGreaterThan(0)
  })

  test('says in its well how many looks the fetched passes hold, and folds the region’s table beneath it', () => {
    const { well, widget } = shown()
    expect(well()).toBe(calendar.resting(calendar.START))
    expect(widget.find('details.tm-values table').text()).toBe('every look')
  })
})

describe('reaching for a look', () => {
  test.each([
    ['pointerenter', 'pointerleave'],
    ['focus', 'blur']
  ])('tells of a look and lights its pass on %s, and lets it go on %s', async (on, off) => {
    const { looks, well, widget } = shown()
    const look                    = looks()[0]!
    await look.trigger(on)
    expect(well()).toBe(look.attributes('aria-label'))
    expect(look.attributes('data-hot')).toBe('')
    expect(widget.find('[data-weeks]').attributes('data-focus')).toBe('')
    await look.trigger(off)
    expect(well()).toBe(calendar.resting(calendar.START))
  })

  test('tells of a look pressed', async () => {
    const { looks, well } = shown()
    await looks()[1]!.trigger('click')
    expect(well()).toBe(looks()[1]!.attributes('aria-label'))
  })
})

describe('reaching for a pass on the axis', () => {
  test('tells of a pass under the pointer, and lets it go once the pointer leaves', async () => {
    const { chip, well } = shown()
    const pass           = calendar.START.numbers[0]!
    await chip(pass).trigger('pointerenter')
    expect(well()).toMatch(new RegExp(`^Pass ${pass} flies`, 'u'))
    await chip(pass).trigger('pointerleave')
    expect(well()).toBe(calendar.resting(calendar.START))
  })

  test('holds a pass pressed lit, through a look under the pointer, until it is pressed again', async () => {
    const { chip, looks, well } = shown()
    const pass                  = calendar.START.numbers[0]!
    await chip(pass).trigger('click')
    const held = well()
    expect(chip(pass).attributes('aria-pressed')).toBe('true')
    await looks()[0]!.trigger('pointerenter')
    await looks()[0]!.trigger('pointerleave')
    await chip(calendar.START.numbers[1]!).trigger('pointerenter')
    expect(well()).toBe(held)
    await chip(pass).trigger('click')
    expect(well()).toBe(calendar.resting(calendar.START))
  })

  test('tells of a pass whose gap the gauge sits in that it gives no look', async () => {
    const { chip, widget, well } = shown()
    await widget.findComponent({ name: 'Menu' }).vm.$emit('update:picked', STONINGTON.station)
    expect(widget.findAll('[data-toggle-group-item]').map(each => each.attributes('tabindex'))).toContain('0')
    const gap = STONINGTON.sides.find(side => !schedule.covering(side))!
    await chip(gap.pass_number).trigger('focus')
    expect(well()).toMatch(/inside the gap, so it gives the gauge no look\.$/u)
  })
})

describe('moving through the span', () => {
  test('opens a place picked from the menu on its own latest missing look', async () => {
    const { well, widget } = shown()
    await widget.findComponent({ name: 'Menu' }).vm.$emit('update:picked', STONINGTON.station)
    expect(widget.findComponent(SpanStrip).props('from')).toBe(calendar.homeOf(STONINGTON))
    expect(well()).toBe(calendar.resting(STONINGTON))
  })

  test('takes the calendar to a look a ring on the strip stands for, and marks it', async () => {
    const { well, widget } = shown()
    const ring             = widget.findAll('[data-ring]')[0]!
    await ring.trigger('pointerdown')
    await ring.trigger('click')
    await glided(1000)
    expect(widget.find('[data-arrived]').exists()).toBe(true)
    expect(well()).toBe(widget.find('[data-arrived]').attributes('aria-label'))
  })

  test('names a ring holding more than one look by the count it shows, then by each look', () => {
    const rings = shown().widget.findAll('[data-ring]').filter(ring => ring.find('span').exists())
    const named = rings.map(ring => ring.attributes('aria-label')!.replace(/ Pass \d+ was due .+(?= Show)/u, ' …'))
    expect(named).toStrictEqual(rings.map(ring =>
      `${ring.get('span').text()} looks the fetched passes lack. … Show the first in the calendar.`))
    expect(rings.length).toBeGreaterThan(0)
  })

  test('steps the window a week at a time with the keys, and names the dates it spans', async () => {
    const { widget } = shown()
    const window     = widget.find('[role="slider"]')
    const from       = widget.findComponent(SpanStrip).props('from')
    await stepOn(window, 'ArrowRight')
    expect(widget.findComponent(SpanStrip).props('from')).toBeCloseTo(from + 7 * dates.DAY)
    expect(window.attributes('aria-valuetext')).toMatch(/^[A-Z][a-z]{2} \d+, \d{4} to [A-Z][a-z]{2} \d+, \d{4}$/u)
  })

  test('sets the window around a press on the strip, and fades the days past the span at its end', async () => {
    const { widget } = shown()
    const track      = widget.find<HTMLElement>('[data-track]')
    track.element.getBoundingClientRect = () => DOMRect.fromRect({ height: 30, width: 1000, x: 0, y: 0 })
    track.element.setPointerCapture = vi.fn<(pointer: number) => void>()
    await track.trigger('pointerdown', { button: 0, clientX: 1000, pointerId: 1 })
    await glided(1000)
    expect(widget.find<HTMLElement>('[data-note]').element.style.visibility).toBe('visible')
    expect(widget.findAll('[data-out]').length).toBeGreaterThan(0)
  })
})

/**
 * The calendar pressed on the strip's last day, with its track laid out a
 * thousand pixels wide.
 */
async function pressed() {
  const { widget } = shown()
  const track      = widget.find<HTMLElement>('[data-track]')
  track.element.getBoundingClientRect = () => DOMRect.fromRect({ height: 30, width: 1000, x: 0, y: 0 })
  track.element.setPointerCapture = vi.fn<(pointer: number) => void>()
  await track.trigger('pointerdown', { button: 0, clientX: 1000, pointerId: 1 })
  return widget
}

describe('the window gliding', () => {
  test('slides the weeks toward a press on the strip, drawing one more week while they slide', async () => {
    const widget    = await pressed()
    const { count } = calendar.windowAt(0)
    await glided(100)
    expect(widget.findAll('[data-sliding] [data-day]')).toHaveLength((count + 1) * 7)
    await glided(1000)
    expect([widget.find('[data-sliding]').exists(), widget.findAll('[data-day]').length])
      .toStrictEqual([false, count * 7])
  })

  test('lands at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const widget    = await pressed()
    const { count } = calendar.windowAt(0)
    expect([widget.find('[data-sliding]').exists(), widget.findAll('[data-day]').length])
      .toStrictEqual([false, count * 7])
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(shown().widget)).toStrictEqual([])
  })
})
