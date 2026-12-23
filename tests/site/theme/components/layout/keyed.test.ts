// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { useKeyed } from '../../../../../docs/.vitepress/theme/components/layout/keyed.ts'
import { scoped } from '../../../common/harness/mounting.ts'

describe('useKeyed', () => {
  it.each([
    ['marks the focused element and its holders where the keyboard draws focus', true, 'seek'],
    ['marks nothing for a focus a click leaves', false, undefined]
  ])('%s', (_, visible, mark) => {
    document.body.innerHTML = '<div><button class="seek">Play</button></div>'
    const button = document.querySelector('button')!
    vi.spyOn(button, 'matches').mockReturnValue(visible)

    scoped(() => useKeyed())
    button.focus()

    expect(button.dataset.keyed).toBe(mark)
    expect(button.parentElement!.dataset.keyed).toBe(mark)

    button.blur()
    expect(button.parentElement!.dataset.keyed).toBeUndefined()
  })
})
