// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { FRAME, after }        from '../../common/harness/mounting.ts'
import { menu, settled, test } from '../../common/kit/menu.ts'

describe('where a menu closes', () => {
  test('closes once the focus leaves it, as Tab moves it on', async () => {
    const { chip, open, press, shown } = menu()
    await chip.trigger('click')
    await after(FRAME)
    await press('Tab')
    shown.find<HTMLElement>('.elsewhere').element.focus()
    await after(FRAME)
    expect([open(), document.activeElement?.className]).toStrictEqual([false, 'elsewhere'])
  })

  test('closes on a press anywhere outside it', async () => {
    const { chip, open, shown } = menu()
    await chip.trigger('click')
    await settled()
    await shown.find('.elsewhere').trigger('pointerdown')
    await after(FRAME)
    expect(open()).toBe(false)
  })
})
