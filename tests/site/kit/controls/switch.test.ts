// @vitest-environment happy-dom
import { Switch }           from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { test } from '../../common/harness/mounting.ts'

/**
 * A switch over `on`, turned by its own words, on the page so a click on its
 * words reaches the checkbox they label.
 */
function turned(on = ref(false)) {
  const toggled = mount({
    render: () => h(Switch, {
      'on'          : on.value,
      'onUpdate:on' : (now: boolean) => { on.value = now }
    }, () => 'Toronto')
  }, { attachTo: document.body })
  return { input: toggled.get('input'), on, toggled }
}

describe('a switch', () => {
  test('reads as a switch named by its own words, which a click on them turns on and off', async () => {
    const { input, on, toggled } = turned()
    const named                  = document.querySelector(`[id="${input.attributes('aria-labelledby')!}"]`)
    expect([input.attributes('role'), input.attributes('type'), named?.textContent])
      .toStrictEqual(['switch', 'checkbox', 'Toronto'])
    await toggled.get('label').trigger('click')
    expect([on.value, input.element.checked]).toStrictEqual([true, true])
    await toggled.get('label').trigger('click')
    expect(on.value).toBe(false)
  })

  test('marks its track and its thumb on while it stands on', async () => {
    const { toggled } = turned(ref(true))
    await toggled.vm.$nextTick()
    expect(['[data-switch-control]', '[data-switch-thumb]'].map(part =>
      toggled.get(part).attributes('data-state'))).toStrictEqual(['checked', 'checked'])
  })

  test('sets whatever its thumb slot draws on the thumb, which a screen reader passes '
     + 'over with the track', () => {
    const toggled = mount({
      render: () => h(Switch, { on: true }, { thumb: () => h('i', { class: 'drawn' }) })
    })
    expect([
      toggled.find('[data-switch-thumb] .drawn').exists(),
      toggled.get('[data-switch-control]').attributes('aria-hidden')
    ]).toStrictEqual([true, 'true'])
  })

  test('names a switch with no words of its own by the attributes a widget hands it, and '
     + 'sets its class, style, and title on the switch as a whole', () => {
    const toggled = mount({
      render: () => h(Switch, {
        'aria-label' : 'Moving drawings',
        'class'      : 'held',
        'on'         : false,
        'title'      : 'Play the moving drawings'
      })
    })
    const input = toggled.get('input')
    expect([
      input.attributes('aria-label'), input.attributes('aria-labelledby'),
      toggled.get('label').classes('held'), toggled.get('label').attributes('title')
    ]).toStrictEqual(['Moving drawings', undefined, true, 'Play the moving drawings'])
  })
})
