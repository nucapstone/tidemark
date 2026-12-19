// @vitest-environment happy-dom
import { Dialog }           from '@tidemark/kit/controls'
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref }           from 'vue'

import { after, test } from '../../common/harness/mounting.ts'

function placed() {
  const open  = ref(false)
  const shown = mount({
    setup() {
      const dialog = new Dialog(open, { ariaLabel: 'Details', preventScroll: false })
      return () => h('div', [
        h('button', { ...dialog.trigger, 'data-open': '' }, 'Open'),
        dialog.open
          ? h('div', dialog.content(), [
            h('h2', dialog.title, 'Details'),
            h('button', { ...dialog.close, 'data-close': '' }, 'Close')
          ])
          : null
      ])
    }
  }, { attachTo: document.body })
  return { open, shown }
}

describe('the dialog control', () => {
  test('opens with role=dialog and aria-modal, and closes via close trigger', async () => {
    const { open, shown } = placed()
    await shown.get('[data-open]').trigger('click')
    const content = shown.get('[role="dialog"]')
    expect([open.value, content.attributes('aria-modal')]).toStrictEqual([true, 'true'])
    await shown.get('[data-close]').trigger('click')
    await after(0)
    expect([open.value, shown.find('[role="dialog"]').exists()]).toStrictEqual([false, false])
  })

  test('supports keepMounted backdrop and content and programmatic setOpen', async () => {
    const open   = ref(false)
    let control! : Dialog
    const shown  = mount({
      setup() {
        control = new Dialog(open, { ariaLabel: 'Sheet', preventScroll: false })
        return () => h('div', [
          h('div', { ...control.backdrop(), 'data-default-backdrop': '' }),
          h('div', { ...control.backdrop(true), 'data-kept-backdrop': '' }),
          h('div', { ...control.content(true), 'data-kept-content': '' })
        ])
      }
    }, { attachTo: document.body })

    expect([
      shown.get('[data-default-backdrop]').attributes('hidden'),
      shown.get('[data-kept-backdrop]').attributes('hidden'),
      shown.get('[data-kept-content]').attributes('hidden')
    ]).toStrictEqual(['', undefined, undefined])

    control.setOpen(true)
    await after(0)
    expect(open.value).toBe(true)
    control.setOpen(false)
    await after(0)
    expect(open.value).toBe(false)
  })
})
