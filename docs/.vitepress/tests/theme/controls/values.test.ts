// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h }   from 'vue'

import { everyValue } from '../../../theme/controls/values.ts'

/**
 * A widget standing over a table of every value it shows, folded shut
 * beneath it.
 */
const folded = () => mount(defineComponent({ setup: () => () => everyValue(() => [h('table', 'every value')]) }))

describe('the fold beneath a widget', () => {
  it('opens on a ring holding a plus beside its words, hidden from a screen reader', () => {
    const summary = folded().get('summary')
    expect([summary.text(), summary.get('.tm-values-ring').attributes('aria-hidden'), summary.findAll('.tm-values-bar')])
      .toMatchObject(['Every value as a table', 'true', { length: 2 }])
  })

  it('sets nothing where the widget stands over no table', () => {
    expect(everyValue()).toBeNull()
  })
})
