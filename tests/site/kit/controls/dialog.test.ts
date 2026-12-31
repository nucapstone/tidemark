// @vitest-environment happy-dom
import { Dialog, type DialogOptions } from '@tidemark/kit/controls'
import { mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, ref } from 'vue'

import { FRAME, after, test } from '../../common/harness/mounting.ts'

function placed(options: DialogOptions = {}) {
  const open = ref(false)
  const shown = mount(
    {
      setup() {
        const dialog = new Dialog(open, { ariaLabel: 'Details', ...options })
        return () =>
          h('div', [
            h('button', { 'data-outside': '' }, 'Outside'),
            h('button', { ...dialog.trigger, 'data-open': '' }, 'Open'),
            dialog.open
              ? h('div', dialog.content(), [
                  h('h2', dialog.title, 'Details'),
                  h('button', { ...dialog.close, 'data-close': '' }, 'Close')
                ])
              : null
          ])
      }
    },
    { attachTo: document.body }
  )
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
    const open = ref(false)
    let control!: Dialog
    const shown = mount(
      {
        setup() {
          control = new Dialog(open, { ariaLabel: 'Sheet', modal: false })
          return () =>
            h('div', [
              h('div', { ...control.backdrop(), 'data-default-backdrop': '' }),
              h('div', { ...control.backdrop(true), 'data-kept-backdrop': '' }),
              h('div', { ...control.content(true), 'data-kept-content': '' })
            ])
        }
      },
      { attachTo: document.body }
    )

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

describe('dialog dismissal and focus', () => {
  test.override({ frame: 'clocked' })

  test('traps focus without locking scroll and ignores outside presses while allowing Escape', async () => {
    const { open, shown } = placed({ closeOnInteractOutside: false, modal: 'trap-focus' })
    await shown.get('[data-open]').trigger('click')
    await after(3 * FRAME)
    expect(shown.get('[role="dialog"]').attributes('aria-modal')).toBe('false')
    expect(document.body.style.overflowY).not.toBe('hidden')
    expect(document.documentElement.style.overflowY).not.toBe('hidden')
    expect(document.activeElement).toBe(shown.get('[data-close]').element)
    shown.get<HTMLElement>('[data-outside]').element.focus()
    expect(document.activeElement).toBe(shown.get('[data-close]').element)
    await shown.get('[data-outside]').trigger('pointerdown')
    await after(FRAME)
    expect(open.value).toBe(true)
    await shown.get('[data-close]').trigger('keydown', { key: 'Escape' })
    await after(FRAME)
    expect([open.value, document.activeElement]).toStrictEqual([false, shown.get('[data-open]').element])
  })

  test('lets focus leave and closes on an outside press without restoring focus', async () => {
    const { open, shown } = placed({ closeOnEscape: false, modal: false, restoreFocus: false })
    await shown.get('[data-open]').trigger('click')
    await after(3 * FRAME)
    expect(shown.get('[role="dialog"]').attributes('aria-modal')).toBe('false')
    const trigger = shown.get<HTMLElement>('[data-open]').element
    trigger.focus()
    expect(document.activeElement).toBe(trigger)
    shown.get<HTMLElement>('[data-close]').element.focus()
    await shown.get('[data-close]').trigger('keydown', { key: 'Escape' })
    expect(open.value).toBe(true)
    await shown.get('[data-outside]').trigger('pointerdown')
    await after(FRAME)
    expect(open.value).toBe(false)
    await after(FRAME)
    expect(document.activeElement).not.toBe(trigger)
  })
})
