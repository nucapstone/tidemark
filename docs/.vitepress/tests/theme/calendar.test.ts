// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { h }                    from 'vue'

import * as calendar           from '../../lib/shared/calendar.ts'
import { SCHEDULE }            from '../../lib/shared/schedule-schemas.ts'
import * as timetable          from '../../lib/shared/timetable.ts'
import { Calendar }            from '../../theme/components/calendar.ts'
import { RecordStrip }         from '../../theme/components/calendar-strip.ts'
import { Menu }                from '../../theme/menu.ts'
import { test }                from '../common/mounting.ts'

const START      = timetable.placeOf(SCHEDULE.calendar.start)
const STONINGTON = timetable.PLACES.find(place => place.name.startsWith('Stonington'))!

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
    chip  : (pass: number) => widget.find(`.tm-spots-spot .tm-spots-chip[aria-label^="Pass ${pass},"]`),
    looks : () => widget.findAll('.tm-calendar-look'),
    well  : () => widget.find('.tm-calendar-well').text(),
    widget
  }
}

describe('the calendar at rest', () => {
  test('opens on the place the tuning names, counting its pass numbers', () => {
    const { widget } = shown()
    expect(widget.find('.tm-menu-title').text()).toBe(START.title)
    expect(widget.find('.tm-calendar-stat').text()).toBe(`${START.numbers.length} looks every 21 days`)
  })

  test('draws every day of its weeks, and a circle for each look that falls in them', () => {
    const { looks, widget } = shown()
    const opening           = calendar.sundayOf(calendar.homeOf(START) + calendar.DAY)
    const drawn             = calendar.weeksFrom(opening).flatMap(week => week.days)
    const days              = new Set(drawn.map(day => day.key))
    const inside            = START.looks.filter(look => days.has(timetable.dayOf(look.time)))
    expect(widget.findAll('.tm-calendar-day')).toHaveLength(SCHEDULE.calendar.weeks * 7)
    expect(looks()).toHaveLength(inside.length)
    expect(widget.findAll('.tm-calendar-missed').length).toBeGreaterThan(0)
  })

  test('says in its well how many looks the record holds, and folds the region’s table beneath it', () => {
    const { well, widget } = shown()
    expect(well()).toBe(calendar.resting(START))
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
    expect(look.classes()).toContain('tm-calendar-hot')
    expect(widget.find('.tm-calendar-grid').classes()).toContain('tm-calendar-focus')
    await look.trigger(off)
    expect(well()).toBe(calendar.resting(START))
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
    const pass           = START.numbers[0]!
    await chip(pass).trigger('pointerenter')
    expect(well()).toMatch(new RegExp(`^Pass ${pass} flies`, 'u'))
    await chip(pass).trigger('pointerleave')
    expect(well()).toBe(calendar.resting(START))
  })

  test('holds a pass pressed lit, through a look under the pointer, until it is pressed again', async () => {
    const { chip, looks, well } = shown()
    const pass                  = START.numbers[0]!
    await chip(pass).trigger('click')
    const held = well()
    expect(chip(pass).attributes('aria-pressed')).toBe('true')
    await looks()[0]!.trigger('pointerenter')
    await looks()[0]!.trigger('pointerleave')
    await chip(START.numbers[1]!).trigger('pointerenter')
    expect(well()).toBe(held)
    await chip(pass).trigger('click')
    expect(well()).toBe(calendar.resting(START))
  })

  test('tells of a pass whose gap the gauge sits in that it gives no look', async () => {
    const { chip, widget, well } = shown()
    await widget.findComponent(Menu).vm.$emit('update:picked', STONINGTON.station)
    const gap = STONINGTON.sides.find(side => !timetable.covering(side))!
    await chip(gap.pass_number).trigger('focus')
    expect(well()).toMatch(/inside the gap, so it gives the gauge no look\.$/u)
  })
})

describe('moving through the record', () => {
  test('opens a place picked from the menu on its own latest missing look', async () => {
    const { well, widget } = shown()
    await widget.findComponent(Menu).vm.$emit('update:picked', STONINGTON.station)
    expect(widget.findComponent(RecordStrip).props('from')).toBe(calendar.homeOf(STONINGTON))
    expect(well()).toBe(calendar.resting(STONINGTON))
  })

  test('takes the calendar to a look a ring on the strip stands for, and marks it', async () => {
    const { well, widget } = shown()
    const ring             = widget.findAll('.tm-record-ring')[0]!
    await ring.trigger('pointerdown')
    await ring.trigger('click')
    expect(widget.find('.tm-calendar-arrived').exists()).toBe(true)
    expect(well()).toBe(widget.find('.tm-calendar-arrived').attributes('aria-label'))
  })

  test('steps the window a week at a time with the keys, and names the dates it spans', async () => {
    const { widget } = shown()
    const window     = widget.find('.tm-record-window')
    const from       = widget.findComponent(RecordStrip).props('from')
    await window.trigger('keydown', { key: 'ArrowRight' })
    expect(widget.findComponent(RecordStrip).props('from')).toBeCloseTo(from + 7 * calendar.DAY)
    expect(window.attributes('aria-valuetext')).toMatch(/^[A-Z][a-z]{2} \d+, \d{4} to [A-Z][a-z]{2} \d+, \d{4}$/u)
  })

  test('sets the window around a press on the strip, and fades the days past the record at its end', async () => {
    const { widget } = shown()
    const track      = widget.find<HTMLElement>('.tm-record-track')
    track.element.getBoundingClientRect = () => DOMRect.fromRect({ height: 30, width: 1000, x: 0, y: 0 })
    track.element.setPointerCapture = vi.fn<(pointer: number) => void>()
    await track.trigger('pointerdown', { button: 0, clientX: 1000, pointerId: 1 })
    expect(widget.find<HTMLElement>('.tm-calendar-note').element.style.visibility).toBe('visible')
    expect(widget.findAll('.tm-calendar-out').length).toBeGreaterThan(0)
  })
})
