// @vitest-environment happy-dom
import { mount }              from '@vue/test-utils'
import { describe, expect }   from 'vitest'
import { defineComponent, h } from 'vue'

import { PARTS, gridded } from '../../../../../docs/.vitepress/theme/components/findings/parts.tsx'
import { test }           from '../../../common/harness/mounting.ts'

describe('the pieces the findings figures share', () => {
  test('draws the zero line apart from the other gridlines', () => {
    const lines = mount(defineComponent({
      render: () => h('svg', gridded([-10, 0, 10], value => value, 0, 100))
    }))
      .findAll('path').map(path => path.classes().join(' '))
    expect(lines).toStrictEqual([PARTS.grid(), PARTS.zero(), PARTS.grid()])
  })
})
