// @vitest-environment happy-dom
import { mount }                 from '@vue/test-utils'
import { describe, expect }      from 'vitest'
import { effectScope, nextTick } from 'vue'

import { PLAN }            from '../../../../../lib/shared/gauges/lanes/plan.ts'
import { LanesPlate }      from '../../../../../theme/components/gauges/lanes/plate.ts'
import { Reading }         from '../../../../../theme/components/gauges/lanes/reading.ts'
import { measuring, test } from '../../../../common/mounting.ts'

/**
 * The lanes drawn on the page, beside the reading they show and a way to reach
 * a seat or an answer of a question by its seat.
 */
function drawn() {
  measuring()
  const reading = effectScope().run(() => new Reading())!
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
    expect([plate.findAll('.tm-lanes-seat').length, plate.findAll('.tm-lanes-link').length])
      .toStrictEqual([PLAN.seats.size, PLAN.links.size])
  })

  test('draws the route after every branch it leaves out', () => {
    const { plate, reading } = drawn()
    const seats = plate.findAll('.tm-lanes-seat').map(seat => seat.attributes('data-seat'))
    expect(seats.slice(-reading.route.value.seats.length)).toStrictEqual(reading.route.value.seats)
  })

  test('dashes every link the route leaves out, and tones each box by the answer that led into it', () => {
    const { plate, seat } = drawn()
    const off = plate.findAll('.tm-lanes-link.tm-lanes-off').length
    expect([off, seat('small').find('g').classes(), seat('join').find('g').classes()])
      .toStrictEqual([PLAN.links.size - 10, ['tm-lanes-no'], ['tm-lanes-off']])
  })

  test('heads each lane with its name', () => {
    const { plate } = drawn()
    expect(plate.findAll('.tm-lanes-name').map(name => name.text()))
      .toStrictEqual(['On disk', 'The fetch decides', 'At the ERDDAP'])
  })

  test('sets a step’s code in the mono face', () => {
    const { seat } = drawn()
    expect(seat('refresh').find('.tm-lanes-code').text()).toBe('--refresh')
  })
})

describe('a question’s answers on the plate', () => {
  test('fills the answer taken and offers the other to take instead', () => {
    const { answer } = drawn()
    expect([answer('saved', 'yes').classes(), answer('saved', 'no').classes()]).toStrictEqual([
      ['tm-lanes-answer', 'tm-lanes-yes', 'tm-lanes-taken'],
      ['tm-lanes-answer', 'tm-lanes-no', 'tm-lanes-takes']
    ])
  })

  test('rests both answers of a question the route never reaches', () => {
    const { answer } = drawn()
    expect(answer('same-join', 'yes').classes()).toContain('tm-lanes-rest')
  })

  test('holds the answer it follows from at a question no reader answers', async () => {
    const { answer, reading } = drawn()
    reading.take('returned')
    await nextTick()
    expect([answer('earlier', 'no').classes(), answer('earlier', 'no').attributes('role')])
      .toStrictEqual([['tm-lanes-answer', 'tm-lanes-no', 'tm-lanes-fixed'], undefined])
  })

  test('names each answer and the question it answers in one sentence', () => {
    const { plate } = drawn()
    for (const title of plate.findAll('.tm-lanes-answer title')) expect(title.text()).toBeHouseSentence()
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
    expect([plate.classes(), seat('saved').classes(), seat('look').classes()]).toStrictEqual([
      ['tm-lanes-plate', 'tm-lanes-focus'],
      expect.arrayContaining(['tm-lanes-in']),
      expect.not.arrayContaining(['tm-lanes-in'])
    ])
  })

  test('sets the row band under the row a reader holds, and keeps it there once they leave', async () => {
    const { plate, seat } = drawn()
    await seat('refresh').trigger('pointermove')
    await plate.trigger('pointerleave')
    const band = plate.find('.tm-lanes-row')
    expect([band.attributes('style'), band.classes()])
      .toStrictEqual(['transform: translateY(172px);', ['tm-lanes-row']])
  })

  test('lights the route an answer leads to', async () => {
    const { answer, plate } = drawn()
    await answer('differs', 'no').trigger('pointermove')
    expect(plate.find('[data-seat="keep"]').classes()).toContain('tm-lanes-in')
  })

  test('lights a lane whose head is held', async () => {
    const { plate, seat } = drawn()
    await plate.find('[data-lane="erddap"] rect').trigger('focusin')
    expect([seat('months').classes(), seat('look').classes()]).toStrictEqual([
      expect.arrayContaining(['tm-lanes-in']),
      expect.not.arrayContaining(['tm-lanes-in'])
    ])
  })

  test('lets every mark go once the pointer leaves or the focus moves off', async () => {
    const { plate, seat } = drawn()
    await seat('refresh').trigger('pointermove')
    await plate.trigger('focusout')
    expect(plate.classes()).not.toContain('tm-lanes-focus')
  })

  test('holds nothing where the pointer falls between the marks', async () => {
    const { plate } = drawn()
    await plate.find('.tm-lanes-band').trigger('pointermove')
    expect(plate.classes()).not.toContain('tm-lanes-focus')
  })
})
