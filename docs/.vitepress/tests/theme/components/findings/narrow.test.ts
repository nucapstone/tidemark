// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { PassAcross }    from '../../../../theme/components/findings/crossing.tsx'
import { GaugeGrouped }  from '../../../../theme/components/findings/gauge.tsx'
import { PassTelescope } from '../../../../theme/components/findings/pass.tsx'
import { resizing }      from '../../../common/harness/mounting.ts'
import { test }          from '../../../common/findings/page.ts'

describe('the offsets page’s figures in a phone’s column', () => {
  test.each([
    ['one gauge pass by pass', GaugeGrouped],
    ['one pass across the gauges', PassAcross],
    ['one pass at its gauge', PassTelescope]
  ] as const)('sets %s with its readout flush with the column’s start', async (_name, figure) => {
    const resize = resizing()
    const widget = mount(figure, { attachTo: document.body })
    await resize(342)
    expect(widget.find('[data-visual] > .grid > .text-start').exists()).toBe(true)
    widget.unmount()
  })
})
