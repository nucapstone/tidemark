// @vitest-environment happy-dom
import { mount }                        from '@vue/test-utils'
import { describe, expect }             from 'vitest'
import { type Ref, defineComponent, h } from 'vue'

import { useCount }             from '../../../../docs/.vitepress/lib/shared/reproduce/counting.ts'
import { after, holding, test } from '../../common/harness/mounting.ts'

/**
 * The count a mounted component keeps, up to 3 at one step every 100
 * milliseconds.
 */
function counted(): Readonly<Ref<number>> {
  let at: Readonly<Ref<number>> | undefined
  mount(defineComponent({ setup: () => { at = useCount(3, 100); return () => h('i') } }))
  return at!
}

describe('a count a preview plays', () => {
  test('counts up one step at a time from the mount and stops at its end', async () => {
    const at     = counted()
    const before = at.value
    await after(250)
    const between = at.value
    await after(500)
    expect([before, between, at.value]).toStrictEqual([0, 2, 3])
  })

  test('stands at its end from the mount while the site’s drawings hold', async () => {
    await holding()
    expect(counted().value).toBe(3)
  })
})
