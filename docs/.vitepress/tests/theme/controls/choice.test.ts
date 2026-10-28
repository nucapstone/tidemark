// @vitest-environment happy-dom
import { mount }              from '@vue/test-utils'
import { describe, expect }   from 'vitest'
import { h, mergeProps, ref } from 'vue'

import { Choice, landing } from '../../../theme/controls/choice.ts'
import { test }   from '../../common/harness/mounting.ts'

const HUES = ['toronto', 'cashmere', 'celadon'] as const

/**
 * A group of the three hues with `from` chosen, on the page so the focus can
 * move among them.
 */
function chosen(from: (typeof HUES)[number] = 'cashmere') {
  const picked = ref<string>(from)
  const choice = new Choice(picked, HUES)
  const group  = mount({
    render: () => h('div', mergeProps(choice.group, { 'aria-label': 'Hue' }), HUES.map(hue =>
      h('button', choice.option(hue), hue)))
  }, { attachTo: document.body })
  return { group, picked }
}

describe('a choice among several', () => {
  test('marks the chosen option checked and leaves only it in the tab order', () => {
    const { group } = chosen()
    const options   = group.findAll('[role=radio]')
    expect(group.attributes('role')).toBe('radiogroup')
    expect(options.map(option => option.attributes('aria-checked'))).toStrictEqual(['false', 'true', 'false'])
    expect(options.map(option => option.attributes('tabindex'))).toStrictEqual(['-1', '0', '-1'])
  })

  test.each([
    { from: 'cashmere', key: 'ArrowRight', to: 'celadon' },
    { from: 'cashmere', key: 'ArrowDown',  to: 'celadon' },
    { from: 'cashmere', key: 'ArrowLeft',  to: 'toronto' },
    { from: 'cashmere', key: 'ArrowUp',    to: 'toronto' },
    { from: 'celadon',  key: 'ArrowRight', to: 'toronto' },
    { from: 'toronto',  key: 'ArrowLeft',  to: 'celadon' },
    { from: 'celadon',  key: 'Home',       to: 'toronto' },
    { from: 'toronto',  key: 'End',        to: 'celadon' }
  ] as const)('moves from $from to $to on $key, and the focus with it', async ({ from, key, to }) => {
    const { group, picked } = chosen(from)
    await group.find('[aria-checked=true]').trigger('keydown', { key })
    expect(picked.value).toBe(to)
    expect(document.activeElement?.textContent).toBe(to)
  })

  test('puts the first option in the tab order where the options no longer hold the choice', () => {
    const picked = ref('indigo')
    const choice = new Choice(picked, HUES)
    expect(HUES.map(hue => choice.option(hue).tabindex)).toStrictEqual([0, -1, -1])
  })

})

describe('what a choice tells a reader and takes from one', () => {
  test('states each option’s place in the group, so a screen reader counts it among its own', () => {
    const { group } = chosen()
    expect(group.findAll('[role=radio]').map(option =>
      [option.attributes('aria-posinset'), option.attributes('aria-setsize')]))
      .toStrictEqual([['1', '3'], ['2', '3'], ['3', '3']])
  })

  test('takes the option a reader clicks', async () => {
    const { group, picked } = chosen()
    await group.findAll('[role=radio]')[0]!.trigger('click')
    expect(picked.value).toBe('toronto')
  })

  test('leaves a key that moves no choice to the page', () => {
    const { group, picked } = chosen()
    const pressed           = new KeyboardEvent('keydown', { cancelable: true, key: 'Enter' })
    group.find('[aria-checked=true]').element.dispatchEvent(pressed)
    expect([picked.value, pressed.defaultPrevented]).toStrictEqual(['cashmere', false])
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
