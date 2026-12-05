// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { Equation } from '../../../../../../docs/.vitepress/theme/components/studies/sources/terms.tsx'
import { test }     from '../../../../common/harness/mounting.ts'

describe('the equation the faders light', () => {
  test('sets every letter in full where none is lit, centered', () => {
    const widget = mount(Equation)
    expect([widget.findAll('.opacity-45'), widget.classes('justify-center')]).toStrictEqual([[], true])
  })

  test('sets back every letter but those lit, from the column’s left edge', () => {
    const widget = mount(Equation, { props: { lit: ['d'], start: true } })
    expect([widget.findAll('.opacity-45').length, widget.classes('justify-start')]).toStrictEqual([4, true])
  })
})
