// @vitest-environment happy-dom
import { Choice, landing }    from '@tidemark/kit/controls'
import { mount }              from '@vue/test-utils'
import { describe, expect }   from 'vitest'
import { h, mergeProps, ref } from 'vue'

import { test } from '../../common/harness/mounting.ts'

const HUES = ['toronto', 'cashmere', 'celadon'] as const

/**
 * A group of the three hues with `from` chosen, each a label holding its
 * radio, on the page so the focus can move among them.
 */
function chosen(from: string = 'cashmere') {
  const picked = ref(from)
  const group  = mount({
    setup() {
      const choice = new Choice(picked, HUES)
      return () => h('div', mergeProps(choice.group, { 'aria-label': 'Hue' }), HUES.map(hue =>
        h('label', choice.option(hue), [choice.radio(hue), hue])))
    }
  }, { attachTo: document.body })
  return { group, picked, radios: group.findAll('input') }
}

describe('how a choice among several reads', () => {
  test('reads as one radio group the widget names, its radios sharing one name', () => {
    const { group, radios } = chosen()
    expect([group.attributes('role'), group.attributes('aria-label'), group.attributes('aria-labelledby')])
      .toStrictEqual(['radiogroup', 'Hue', undefined])
    expect([new Set(radios.map(radio => radio.attributes('name'))).size, radios.map(radio => radio.attributes('type'))])
      .toStrictEqual([1, ['radio', 'radio', 'radio']])
  })

  test('checks the chosen option’s radio and marks its label checked', () => {
    const { group, radios } = chosen()
    expect(radios.map(radio => (radio.element as HTMLInputElement).checked)).toStrictEqual([false, true, false])
    expect(group.findAll('label').map(label => label.attributes('data-state')))
      .toStrictEqual(['unchecked', 'checked', 'unchecked'])
  })

  test('sets every option as a pill in one row the widget names, each reading its words', () => {
    const row = mount({ setup: () => { const choice = new Choice(ref('celadon'), HUES); return () => choice.pills('Hue', hue => hue.toUpperCase()) } })
    expect([row.attributes('role'), row.attributes('aria-label')]).toStrictEqual(['radiogroup', 'Hue'])
    expect(row.findAll('label').map(label => [label.text(), label.attributes('data-state')]))
      .toStrictEqual([['TORONTO', 'unchecked'], ['CASHMERE', 'unchecked'], ['CELADON', 'checked']])
  })

  test('checks none where the options no longer hold the choice', () => {
    const { radios } = chosen('indigo')
    expect(radios.map(radio => (radio.element as HTMLInputElement).checked)).toStrictEqual([false, false, false])
  })

})

describe('picking from a choice', () => {
  test('takes the option a reader picks, as the browser checks its radio', async () => {
    const { group, picked, radios } = chosen()
    await radios[0]!.trigger('click')
    expect([picked.value, group.findAll('label')[0]!.attributes('data-state')]).toStrictEqual(['toronto', 'checked'])
  })

  test.each([
    { from: 'celadon', key: 'Home', to: 'toronto' },
    { from: 'toronto', key: 'End',  to: 'celadon' }
  ] as const)('moves from $from to $to on $key, and the focus with it', async ({ from, key, to }) => {
    const { picked, radios } = chosen(from)
    await radios[HUES.indexOf(from)]!.trigger('keydown', { key })
    expect([picked.value, (document.activeElement as HTMLInputElement).value]).toStrictEqual([to, String(HUES.indexOf(to))])
  })

  test('leaves a key that moves no choice to the page and the browser', () => {
    const { picked, radios } = chosen()
    const pressed            = new KeyboardEvent('keydown', { cancelable: true, key: 'Enter' })
    radios[1]!.element.dispatchEvent(pressed)
    expect([picked.value, pressed.defaultPrevented]).toStrictEqual(['cashmere', false])
  })

  test('names a radio by what a widget hands it, where its label holds no words', () => {
    const named = mount({
      setup() {
        const choice = new Choice(ref('toronto'), HUES)
        return () => h('div', choice.group, HUES.map(hue => h('label', choice.option(hue), [choice.radio(hue, { 'aria-label': hue })])))
      }
    })
    expect(named.findAll('input').map(radio => [radio.attributes('aria-label'), radio.attributes('aria-labelledby')]))
      .toStrictEqual(HUES.map(hue => [hue, undefined]))
  })

  test('keeps the radios of two choices on one page in groups of their own', async () => {
    const picks = [ref('toronto'), ref('celadon')]
    const page  = mount({
      setup() {
        const choices = picks.map(picked => new Choice(picked, HUES))
        return () => h('div', choices.map(choice => h('div', choice.group, HUES.map(hue =>
          h('label', choice.option(hue), [choice.radio(hue), hue])))))
      }
    }, { attachTo: document.body })
    const [one, two] = page.findAll('[role=radiogroup]')
    expect(one!.get('input').attributes('name')).not.toBe(two!.get('input').attributes('name'))
    await two!.findAll('input')[1]!.trigger('click')
    expect([picks[0]!.value, picks[1]!.value]).toStrictEqual(['toronto', 'cashmere'])
  })
})

describe('where a key lands', () => {
  test.each([
    { at: 2, key: 'ArrowRight', wrap: true,  want: 0 },
    { at: 0, key: 'ArrowLeft',  wrap: true,  want: 2 },
    { at: 2, key: 'ArrowRight', wrap: false, want: 2 },
    { at: 0, key: 'ArrowLeft',  wrap: false, want: 0 },
    { at: 1, key: 'ArrowDown',  wrap: false, want: 2 },
    { at: 1, key: 'End',        wrap: false, want: 2 },
    { at: 1, key: 'Home',       wrap: false, want: 0 },
    { at: 1, key: 'a',          wrap: false, want: undefined }
  ])('lands $key from $at at $want, wrapping where $wrap', ({ at, key, want, wrap }) => {
    expect(landing(key, at, 3, wrap)).toBe(want)
  })
})
