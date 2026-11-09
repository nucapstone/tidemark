// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { defineComponent }  from 'vue'

import * as found  from '../../../../lib/shared/findings/traces.ts'
import { strip }   from '../../../../theme/components/findings/offset.tsx'
import { test }    from '../../../common/harness/mounting.ts'

/**
 * The first shipped trace with its residual set to `residual` centimeters.
 */
const at = (residual: number): found.Trace => ({ ...found.TRACES[0]!, residual })

describe('the strip of every residual', () => {
  test('counts at each edge the passes beyond its reach', () => {
    const passes = [0, 1, -1, 0.5, 200, -300, 250].map(at)
    const labels = mount(defineComponent({ render: () => strip(passes, 600, '') })).findAll('text').map(text => text.text())
    expect(labels).toEqual(expect.arrayContaining(['← 1 below', '2 above →']))
  })
})
