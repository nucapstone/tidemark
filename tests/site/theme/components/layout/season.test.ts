// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { defineComponent, h }   from 'vue'

import { OCTOBER, useOctober } from '../../../../../docs/.vitepress/theme/components/layout/season.ts'
import { test }                from '../../../common/harness/mounting.ts'

const Seasoned = defineComponent({
  setup() {
    useOctober()
    return () => h('div')
  }
})

const marked = (): boolean => document.documentElement.hasAttribute(OCTOBER)

describe('the season by the reader’s own clock', () => {
  test.each([
    { at: new Date(2026, 8, 30, 23, 59), october: false, said: 'the last minute of September' },
    { at: new Date(2026, 9, 1, 0, 0),    october: true,  said: 'the first minute of October' },
    { at: new Date(2026, 9, 31, 23, 59), october: true,  said: 'the last minute of October' },
    { at: new Date(2026, 10, 1, 0, 0),   october: false, said: 'the first minute of November' }
  ])('marks the page’s root through October alone ($said)', async ({ at, october }) => {
    vi.setSystemTime(at)
    await mount(Seasoned).vm.$nextTick()
    expect(marked()).toBe(october)
  })

  test('marks nothing before the page is mounted, so the server’s page and the browser’s match', () => {
    vi.setSystemTime(new Date(2026, 9, 15))
    const seen = { before: true }
    mount(defineComponent({
      setup() {
        useOctober()
        seen.before = marked()
        return () => h('div')
      }
    }))
    expect(seen.before).toBe(false)
  })
})
