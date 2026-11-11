// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { defineComponent, h } from 'vue'

import { PARTS, gridded, scaled } from '../../../../theme/components/findings/parts.tsx'
import { test }                   from '../../../common/harness/mounting.ts'

describe('the pieces the findings figures share', () => {
  test('pads a run of equal values 5 cm either side, setting them midway down the plot', () => {
    const { grid, y } = scaled([3, 3, 3], 0, 100)
    expect([y(3), y(-2), y(8)]).toStrictEqual([50, 100, 0])
    expect(grid).toContain(0)
  })

  test('draws the zero line apart from the other gridlines', () => {
    const lines = mount(defineComponent({ render: () => h('svg', gridded([-10, 0, 10], value => value, 0, 100)) }))
      .findAll('path').map(path => path.classes().join(' '))
    expect(lines).toStrictEqual([PARTS.grid(), PARTS.zero(), PARTS.grid()])
  })
})
