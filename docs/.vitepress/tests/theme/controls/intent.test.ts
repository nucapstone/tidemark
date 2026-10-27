// @vitest-environment happy-dom
import { DOMWrapper, mount } from '@vue/test-utils'
import { describe, expect }  from 'vitest'
import { defineComponent, h, useTemplateRef } from 'vue'

import { PAUSES }        from '../../../lib/shared/drawing/timing.ts'
import { Intent }        from '../../../theme/controls/intent.ts'
import { after, test }   from '../../common/harness/mounting.ts'

/**
 * A reveal standing in a box with a button inside it, beside a button outside
 * it, which reads whether the reveal stands open.
 */
function revealed() {
  let intent: Intent | undefined
  const Reveal = defineComponent({
    setup() {
      intent = new Intent(useTemplateRef<HTMLElement>('root'))
      return () => h('div', { class: 'tm-reveal', ref: 'root', ...intent!.handlers }, [
        h('button', { class: 'tm-inside', onClick: intent!.press, type: 'button' })
      ])
    }
  })
  const page = mount({ render: () => h('div', [h(Reveal), h('button', { class: 'tm-outside', type: 'button' })]) }, { attachTo: document.body })
  return { on: () => intent!.on.value, reveal: page.find('.tm-reveal'), page }
}

const mouse = (reveal: DOMWrapper<Element>, type: string, at = 10) => reveal.trigger(type, { clientX: at, clientY: at, pointerType: 'mouse' })

describe('a calm reveal', () => {
  test('opens once a mouse has rested on it for the intent pause, and not a moment before', async () => {
    const { on, reveal } = revealed()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.intent - 1)
    const early = on()
    await after(1)
    expect([early, on()]).toStrictEqual([false, true])
  })

  test('opens nothing for a pointer crossing it on its way elsewhere', async () => {
    const { on, reveal } = revealed()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.intent / 2)
    await mouse(reveal, 'pointerleave')
    await after(PAUSES.intent + PAUSES.grace)
    expect(on()).toBe(false)
  })

  test('starts the wait again for a mouse that keeps moving across it', async () => {
    const { on, reveal } = revealed()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.intent - 10)
    await mouse(reveal, 'pointermove', 40)
    await after(20)
    const moved = on()
    await after(PAUSES.intent)
    expect([moved, on()]).toStrictEqual([false, true])
  })

  test('keeps waiting for a mouse that drifts less than its stillness allows', async () => {
    const { on, reveal } = revealed()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.intent - 10)
    await mouse(reveal, 'pointermove', 12)
    await after(10)
    expect(on()).toBe(true)
  })
})

describe('a calm reveal closing', () => {
  test('closes the grace pause after the mouse leaves, staying open for one that slips back', async () => {
    const { on, reveal } = revealed()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.intent)
    await mouse(reveal, 'pointerleave')
    await after(PAUSES.grace / 2)
    const held = on()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.grace)
    const kept = on()
    await mouse(reveal, 'pointerleave')
    await after(PAUSES.grace)
    expect([held, kept, on()]).toStrictEqual([true, true, false])
  })

  test('shuts on Escape under a mouse still resting on it', async () => {
    const { on, reveal } = revealed()
    await mouse(reveal, 'pointerenter')
    await after(PAUSES.intent)
    await reveal.trigger('keydown', { key: 'Escape' })
    expect(on()).toBe(false)
  })
})

describe('a calm reveal under a finger, a press, and the keyboard', () => {
  test('takes no finger as a mouse resting on it', async () => {
    const { on, reveal } = revealed()
    await reveal.trigger('pointerenter', { pointerType: 'touch' })
    await after(PAUSES.intent)
    expect(on()).toBe(false)
  })

  test('holds open from a press until a press elsewhere, which Escape shuts as well', async () => {
    const { on, page, reveal } = revealed()
    await page.find('.tm-inside').trigger('click')
    const pressed = on()
    await page.find('.tm-outside').trigger('pointerdown')
    const elsewhere = on()
    await page.find('.tm-inside').trigger('click')
    await reveal.trigger('keydown', { key: 'Escape' })
    expect([pressed, elsewhere, on()]).toStrictEqual([true, false, false])
  })

  test('opens while the keyboard’s focus stands in it and shuts once it leaves', async () => {
    const { on, page, reveal } = revealed()
    const inside = page.find('.tm-inside').element as HTMLButtonElement
    inside.focus()
    reveal.element.querySelector = (() => inside) as never
    await reveal.trigger('focusin')
    const focused = on()
    await reveal.trigger('focusout', { relatedTarget: page.find('.tm-outside').element })
    expect([focused, on()]).toStrictEqual([true, false])
  })
})
