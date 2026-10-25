// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import { faceOf }               from '../../../../lib/shared/drawing/schemas.ts'
import * as network             from '../../../../lib/shared/network/schemas.ts'
import { EstablishZ }           from '../../../../theme/components/network/establish.ts'
import { asking, frames, test } from '../../../common/harness/mounting.ts'

const CHAIN = network.ORBITED
const FACE  = faceOf(CHAIN.deck)

/**
 * The switch mounted on the page.
 */
const placed = (props: Record<string, unknown> = {}): VueWrapper => mount(EstablishZ, { attachTo: document.body, props })

/**
 * Where the drawing shown stands its sea, as the shift its transform list
 * carries last, down from where the drawing was drawn.
 */
const seaShift = (switched: VueWrapper): number => {
  const sea = switched.get('.tm-stack-now .tr-sea').element as SVGGraphicsElement
  const { baseVal } = sea.transform
  return baseVal.getItem(baseVal.numberOfItems - 1).matrix.f
}

/**
 * Each bar of the upright gauge by its letter, beside the height it stands.
 */
const barred = (switched: VueWrapper): string[] =>
  switched.findAll('.tm-establish-bar').map(bar => `${bar.attributes('data-bar')} ${(bar.element as HTMLElement).style.height}`)

describe('the switch between the two ways', () => {
  test('sets a crew fixing z beside a pass reading h, the crew picked first', () => {
    const options = placed().findAll('[role="radio"]')
    expect(options.map(option => [option.text(), option.attributes('aria-checked')])).toStrictEqual([
      ['Fixes zA survey crew', 'true'],
      ['Reads hA SWOT pass', 'false']
    ])
  })

  test.each([
    { key: 'ArrowRight', way: 'pass' },
    { key: 'End',        way: 'pass' },
    { key: 'ArrowLeft',  way: 'pass' }
  ])('moves the choice to the $way on $key, saying it has been used', async ({ key, way }) => {
    const switched = placed()
    await switched.findAll('[role="radio"]')[0]!.trigger('keydown', { key })
    expect(switched.get('.tm-establish-switch').attributes('data-at')).toBe(way)
    expect(switched.emitted('used')).toStrictEqual([[way]])
  })

  test.for(Object.values(network.WAYS).map((way, index) => [way.title, way.caption, index] as const))(
    'shows the caption of %s beneath its drawing alone', async ([, caption, index]) => {
    const switched = placed()
    await switched.findAll('[role="radio"]')[index]!.trigger('click')
    expect(switched.get('.tm-establish-caption .tm-stack-now').text()).toBe(caption)
  })

  test('sets each length a way leaves to follow from the other two hatched on the gauge', async () => {
    const switched = placed()
    const follows  = () => switched.findAll('.tm-establish-bar').map(bar => bar.classes('tm-establish-follows'))
    const crew     = follows()
    await switched.findAll('[role="radio"]')[1]!.trigger('click')
    expect([crew, follows()]).toStrictEqual([[false, false, true], [true, false, false]])
  })
})

describe('the water’s grip', () => {
  test('names the range the water can reach, short of the datum and the sensor, as a slider', () => {
    const grip = placed().get('[role="slider"]')
    expect([grip.attributes('aria-valuemin'), grip.attributes('aria-valuemax')]).toStrictEqual(['16', '84'])
    expect(grip.attributes('aria-valuetext')).toMatch(/^The water stands \d+ percent of the way up to the sensor$/u)
  })

  test('takes a drag on the grip alone, which no touch scrolls the page from', () => {
    const switched = placed()
    expect((switched.get('[role="slider"]').element as HTMLElement).style.touchAction).toBe('none')
    expect(switched.findAll('[style*="touch-action"]')).toHaveLength(1)
  })

  test.each([
    { key: 'Home', percent: '16' },
    { key: 'End',  percent: '84' }
  ])('sends the water to the end of its reach $key names', async ({ key, percent }) => {
    const switched = placed()
    await switched.get('[role="slider"]').trigger('keydown', { key })
    expect(switched.get('[role="slider"]').attributes('aria-valuenow')).toBe(percent)
    expect(switched.emitted('used')).toStrictEqual([['crew']])
  })

  test('names itself until a reader first moves the water', async () => {
    const switched = placed()
    const named    = () => switched.get('[role="slider"]').classes('tm-establish-moved')
    const before   = named()
    await switched.get('[role="slider"]').trigger('keydown', { key: 'ArrowUp' })
    expect([before, named()]).toStrictEqual([false, true])
  })
})

describe('the water as a reader moves it', () => {
  test('lands where it is sent at once for a reader who prefers reduced motion, the bars with it', async () => {
    await asking('reduce')
    const switched = placed()
    await nextTick()
    await switched.get('[role="slider"]').trigger('keydown', { key: 'Home' })
    expect(barred(switched)).toStrictEqual(['z ', 'd 84%', 'h 16%'])
    expect(seaShift(switched)).toBeCloseTo(CHAIN.datum - 0.16 * (CHAIN.datum - FACE) - (FACE + network.WATER.clear), 3)
  })

  test('eases toward where it is sent and settles there', async () => {
    const switched = placed()
    await nextTick()
    await switched.get('[role="slider"]').trigger('keydown', { key: 'End' })
    frames(0.05)
    const easing = barred(switched)
    frames(2)
    expect(easing).not.toStrictEqual(['z ', 'd 16%', 'h 84%'])
    expect(barred(switched)).toStrictEqual(['z ', 'd 16%', 'h 84%'])
  })

  test('asks for no further frame once the water has settled', async () => {
    const switched = placed()
    await nextTick()
    await switched.get('[role="slider"]').trigger('keydown', { key: 'End' })
    frames(2)
    const asked = vi.mocked(requestAnimationFrame).mock.calls.length
    frames(1)
    expect(vi.mocked(requestAnimationFrame).mock.calls.length).toBe(asked)
  })

  test('lands at once wherever the switch is set aside', async () => {
    const switched = placed()
    await nextTick()
    await switched.get('[role="slider"]').trigger('keydown', { key: 'Home' })
    await switched.setProps({ shown: false })
    expect(barred(switched)).toStrictEqual(['z ', 'd 84%', 'h 16%'])
  })
})
