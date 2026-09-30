// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import { CommandCalendar } from '../../../../../theme/components/command/folder/calendar.ts'
import { test }     from '../../../../common/mounting.ts'

/**
 * The calendar for the last day of a fetch the task runs from 2023-01-19 to
 * 2026-08-31, once it has taken the keyboard's focus.
 */
async function opened(props: Record<string, unknown> = {}): Promise<VueWrapper> {
  const days = mount(CommandCalendar, {
    attachTo : document.body,
    props    : {
      count   : 2,
      label   : 'Pick the day for --end',
      late    : true,
      pinned  : '2026-08-31',
      span    : ['2023-01-19', '2026-08-31'],
      taskDay : 'the task’s last day',
      value   : '2026-08-31',
      ...props
    }
  })
  await nextTick()
  await nextTick()
  return days
}

const titles = (days: VueWrapper): string[] => days.findAll('.tm-command-calendar-title').map(title => title.text())

const day = (days: VueWrapper, on: string) => days.find(`[data-day="${on}"]`)

describe('the months in view', () => {
  test.for([
    { late: true, titles: ['July 2026', 'August 2026'] },
    { late: false, titles: ['August 2026', 'September 2026'] }
  ])('set the day’s own month on the span’s inside '
   + 'where late is $late', async ({ late, titles: shown }) => {
    expect(titles(await opened({ late }))).toStrictEqual(shown)
  })

  test('set one month where the panel has room for one', async () => {
    expect(titles(await opened({ count: 1 }))).toStrictEqual(['August 2026'])
  })

  test.for([
    { by: 'Previous month', shown: ['June 2026', 'July 2026'] },
    { by: 'Next month', shown: ['August 2026', 'September 2026'] },
    { by: 'Previous year', shown: ['July 2025', 'August 2025'] },
    { by: 'Next year', shown: ['July 2027', 'August 2027'] }
  ])('turn over on $by', async ({ by, shown }) => {
    const days = await opened()
    await days.find(`[aria-label="${by}"]`).trigger('click')
    expect(titles(days)).toStrictEqual(shown)
  })

  test('open on today’s month where neither the reader nor a task has set a day', async () => {
    vi.setSystemTime(new Date('2026-03-10T12:00:00Z'))
    expect(titles(await opened({ late: false, pinned: null, value: '' })))
      .toStrictEqual(['March 2026', 'April 2026'])
  })
})

describe('the days', () => {
  test('fill the day picked, ring the task’s day, band the span, and name each for a reader', async () => {
    const days = await opened({ value: '2026-08-15' })
    expect(day(days, '2026-08-15').attributes('aria-current')).toBe('date')
    expect(day(days, '2026-08-31').classes())
      .toStrictEqual(expect.arrayContaining(['tm-command-calendar-task', 'tm-command-calendar-to']))
    expect(day(days, '2026-08-31').attributes('aria-label'))
      .toBe('Aug 31, 2026, in the fetch, the task’s last day')
    expect(day(days, '2026-07-05').classes()).toContain('tm-command-calendar-from')
  })

  test('take the keyboard to the day picked, and pick a day a reader clicks', async () => {
    const days = await opened()
    expect(document.activeElement).toBe(day(days, '2026-08-31').element)
    await day(days, '2026-08-03').trigger('click')
    expect(days.emitted('pick')).toStrictEqual([['2026-08-03']])
  })

  test('move the keyboard a day or a week on the arrows, turning the months over where it '
     + 'leaves them', async () => {
    const days = await opened()
    await day(days, '2026-08-31').trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(titles(days)).toStrictEqual(['August 2026', 'September 2026'])
    expect(document.activeElement).toBe(day(days, '2026-09-01').element)
    await day(days, '2026-09-01').trigger('keydown', { key: 'ArrowUp' })
    await nextTick()
    expect(document.activeElement).toBe(day(days, '2026-08-25').element)
    await day(days, '2026-08-03').trigger('keydown', { key: 'ArrowUp' })
    expect(titles(days)).toStrictEqual(['July 2026', 'August 2026'])
  })

  test('leave the keyboard where it is on a key that moves nothing', async () => {
    const days = await opened()
    await day(days, '2026-08-31').trigger('keydown', { key: 'Enter' })
    await days.find('.tm-command-calendar-months').trigger('keydown', { key: 'ArrowRight' })
    expect(titles(days)).toStrictEqual(['July 2026', 'August 2026'])
  })

  test('tell the panel each day the pointer reaches, and nothing once it leaves them', async () => {
    const days = await opened()
    await day(days, '2026-08-10').trigger('pointerenter')
    await days.find('.tm-command-calendar-months').trigger('pointerleave')
    expect(days.emitted('point')!.slice(-2)).toStrictEqual([['2026-08-10'], [null]])
  })
})

describe('the legend', () => {
  test('sets out the span in words', async () => {
    expect((await opened()).find('.tm-command-calendar-span').text()).toBe('Jan 19, 2023 to Aug 31, 2026, 1,321 days')
  })

  test('sets out nothing where the span is not whole', async () => {
    expect((await opened({ span: ['2026-08-31'] })).find('.tm-command-calendar-span').text()).toBe('')
  })

  test('offers the task’s day where it differs from the day picked, and picks it', async () => {
    const days = await opened({ value: '2026-08-15' })
    const use  = days.find('.tm-command-calendar-use')
    expect(use.attributes('aria-label')).toBe('Use the task’s last day, Aug 31, 2026')
    await use.trigger('click')
    expect(days.emitted('pick')).toStrictEqual([['2026-08-31']])
  })

  test('offers no shortcut where the day picked is the task’s own', async () => {
    expect((await opened()).find('.tm-command-calendar-use').exists()).toBe(false)
  })
})
