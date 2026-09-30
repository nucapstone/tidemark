// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { Switch } from '../../../theme/controls/switch.ts'
import { test }   from '../../common/mounting.ts'

describe('a switch', () => {
  test('turns on and off as a switch a reader clicks, its own words naming it', async () => {
    const on      = ref(false)
    const toggled = mount({
      render: () => h(Switch, {
        'on'          : on.value,
        'onUpdate:on' : (now: boolean) => { on.value = now }
      }, () => 'Toronto')
    })
    const button  = toggled.find('button')
    expect([button.attributes('role'), button.attributes('aria-checked'), button.text()])
      .toStrictEqual(['switch', 'false', 'Toronto'])
    await button.trigger('click')
    expect([on.value, button.attributes('aria-checked')]).toStrictEqual([true, 'true'])
    await button.trigger('click')
    expect(on.value).toBe(false)
  })
})
