// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { PLAN }            from '../../../../../../docs/.vitepress/lib/shared/gauges/lanes/plan.ts'
import { LanesPlate }      from '../../../../../../docs/.vitepress/theme/components/gauges/lanes/plate.tsx'
import { newReading }      from '../../../../common/gauges/lanes.ts'
import { measuring, test } from '../../../../common/harness/mounting.ts'

/**
 * The lanes drawn on the page, beside the reading they show and a way to reach
 * a seat or an answer of a question by its seat.
 */
function drawn() {
  measuring()
  const reading = newReading()
  const plate   = mount(LanesPlate, { attachTo: document.body, props: { reading } })
  return {
    answer  : (seat: string, word: 'no' | 'yes') => plate.find(`[data-seat="${seat}"] [data-answer="${word}"]`),
    plate   : plate,
    reading : reading,
    seat    : (key: string) => plate.find(`[data-seat="${key}"]`)
  }
}

describe('the lanes on the page', () => {
  test('draws every seat and every link the plate lays out', () => {
    const { plate } = drawn()
    expect([plate.findAll('[data-seat]').length, plate.findAll('[data-link]').length])
      .toStrictEqual([PLAN.seats.size, PLAN.links.size])
  })

  test('draws the route after every branch it leaves out', () => {
    const { plate, reading } = drawn()
    const seats = plate.findAll('[data-seat]').map(seat => seat.attributes('data-seat'))
    expect(seats.slice(-reading.route.value.seats.length)).toStrictEqual(reading.route.value.seats)
  })

  test('dashes every link the route leaves out, and tones each box by the answer that led into it', () => {
    const { plate, seat } = drawn()
    const off = plate.findAll('[data-link][data-off]').length
    expect([off, seat('small').find('g').attributes('data-tone'), seat('join').find('g').attributes('data-tone')])
      .toStrictEqual([PLAN.links.size - 10, 'no', 'off'])
  })

  test('heads each lane with its name', () => {
    const { plate } = drawn()
    expect(plate.findAll('[data-name]').map(name => name.text()))
      .toStrictEqual(['On disk', 'The fetch decides', 'At the ERDDAP'])
  })

  test('sets a step’s code in the mono face', () => {
    const { seat } = drawn()
    expect(seat('refresh').find('[data-code]').text()).toBe('--refresh')
  })
})

describe('a question’s answers on the plate', () => {
  test('fills the answer taken and offers the other to take instead', () => {
    const { answer } = drawn()
    expect([answer('saved', 'yes').attributes('data-answered'), answer('saved', 'no').attributes('data-answered')])
      .toStrictEqual(['taken', 'takes'])
  })

  test('rests both answers of a question the route never reaches', () => {
    const { answer } = drawn()
    expect(answer('same-join', 'yes').attributes('data-answered')).toBe('rest')
  })

  test('holds the answer it follows from at a question no reader answers', async () => {
    const { answer, reading } = drawn()
    reading.take('returned')
    await nextTick()
    expect([answer('earlier', 'no').attributes('data-answered'), answer('earlier', 'no').attributes('role')])
      .toStrictEqual(['fixed', undefined])
  })

  test('names each answer and the question it answers in one sentence', () => {
    const { plate } = drawn()
    const titles = plate.findAll('[data-answer] title').map(title => title.text())
    expect(titles).toStrictEqual(titles.map(() => expect.toBeHouseSentence()))
  })

  test('names an answer a reader may take for its question', () => {
    const { answer } = drawn()
    expect(answer('differs', 'no').attributes('aria-label'))
      .toBe('Answer no to “Does any month differ from what is saved?” instead.')
  })

})

describe('taking an answer on the plate', () => {
  test('takes an answer pressed, and one keyed with Enter or Space', async () => {
    const { answer, reading } = drawn()
    await answer('differs', 'no').trigger('click')
    const pressed = reading.route.value.seats.at(-1)
    await answer('differs', 'yes').trigger('keydown', { key: 'Enter' })
    const keyed = reading.route.value.seats.at(-1)
    await answer('small', 'no').trigger('keydown', { key: ' ' })
    expect([pressed, keyed, reading.route.value.seats.includes('join')]).toStrictEqual(['keep', 'save', true])
  })

  test('takes nothing pressed outside an answer it offers, or keyed with another key', async () => {
    const { answer, reading, seat } = drawn()
    await seat('look').trigger('click')
    await answer('saved', 'yes').trigger('click')
    await answer('saved', 'no').trigger('keydown', { key: 'Tab' })
    expect(reading.situation.value.everyday).toBe(true)
  })
})

describe('holding a mark on the plate', () => {
  test('lights a held box and what it links to, and dims the rest', async () => {
    const { plate, seat } = drawn()
    await seat('refresh').find('rect').trigger('pointermove')
    expect([plate.attributes('data-focus'), seat('saved').attributes('data-in'), seat('look').attributes('data-in')])
      .toStrictEqual(['', '', undefined])
  })

  test('sets the row band under the row a reader holds, and keeps it there once they leave', async () => {
    const { plate, seat } = drawn()
    await seat('refresh').trigger('pointermove')
    await plate.trigger('pointerleave')
    const band = plate.find('[data-row]')
    expect([band.attributes('style'), band.classes('opacity-0')]).toStrictEqual(['transform: translateY(172px);', true])
  })

  test('lights the route an answer leads to', async () => {
    const { answer, plate } = drawn()
    await answer('differs', 'no').trigger('pointermove')
    expect(plate.find('[data-seat="keep"]').attributes('data-in')).toBe('')
  })

  test('lights a lane whose head is held', async () => {
    const { plate, seat } = drawn()
    await plate.find('[data-lane="erddap"] rect').trigger('focusin')
    expect([seat('months').attributes('data-in'), seat('look').attributes('data-in')]).toStrictEqual(['', undefined])
  })

  test('lets every mark go once the pointer leaves or the focus moves off', async () => {
    const { plate, seat } = drawn()
    await seat('refresh').trigger('pointermove')
    await plate.trigger('focusout')
    expect(plate.attributes('data-focus')).toBeUndefined()
  })

  test('holds nothing where the pointer falls between the marks', async () => {
    const { plate } = drawn()
    await plate.find('[data-band]').trigger('pointermove')
    expect(plate.attributes('data-focus')).toBeUndefined()
  })
})
