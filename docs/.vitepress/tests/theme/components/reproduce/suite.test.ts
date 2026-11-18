// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { PHASES }        from '../../../../lib/shared/reproduce/script.ts'
import { SuiteLanes }    from '../../../../theme/components/reproduce/suite.tsx'
import { holding, test } from '../../../common/harness/mounting.ts'

describe('the suite’s run', () => {
  test('reads as running until the last module has run', () => {
    expect(mount(SuiteLanes).text()).toContain('running27 deselected…')
  })

  test('closes on the tests passed and the time the run took once every module has run', async () => {
    await holding()
    const shown = mount(SuiteLanes)
    await nextTick()
    const took = PHASES.find(step => step.label === 'Tests')!.took
    expect(shown.text()).toContain(`6,090 passed27 deselected${took}`)
  })
})
