// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { CoopsThrottle }                  from '../../../../../../docs/.vitepress/theme/components/gauges/throttle/throttle.tsx'
import { frames, resizing, seeing, test } from '../../../../common/harness/mounting.ts'

/**
 * The throttle on the page, beside a way to tell it it has come into view.
 */
function shown() {
  const seen   = seeing()
  const widget = mount(CoopsThrottle, { attachTo: document.body })
  return { seen, widget }
}

describe('the throttle’s host', () => {
  test('refuses while a pointer holds it, and lets go when the pointer does', async () => {
    const { widget } = shown()
    const host       = widget.find('[role=button]')
    host.element.setPointerCapture = () => {}
    await host.trigger('pointerdown', { pointerId: 1 })
    const held = [host.attributes('aria-pressed'), host.text()]
    await host.trigger('pointerup')
    expect([held, host.attributes('aria-pressed')]).toStrictEqual([['true', 'Refusing'], 'false'])
  })

  test.each([' ', 'Enter'])('refuses while the %j key holds it', async key => {
    const { widget } = shown()
    const host       = widget.find('[role=button]')
    await host.trigger('keydown', { key })
    const held = host.attributes('aria-pressed')
    await host.trigger('keyup', { key })
    expect([held, host.attributes('aria-pressed')]).toStrictEqual(['true', 'false'])
  })

  test('leaves every other key to the page', async () => {
    const { widget } = shown()
    const host       = widget.find('[role=button]')
    await host.trigger('keydown', { key: 'a' })
    expect(host.attributes('aria-pressed')).toBe('false')
  })
})

describe('the throttle running', () => {
  test('sends the whole fetch at once while the host answers', async () => {
    const { seen, widget } = shown()
    await seen(true)
    frames(4)
    await widget.vm.$nextTick()
    expect(widget.text()).toContain('16 at once')
  })

  test('narrows the door, lights the ladder, and counts the wait down while the host refuses', async () => {
    const { seen, widget } = shown()
    await seen(true)
    await widget.find('[role=button]').trigger('keydown', { key: 'Enter' })
    frames(5)
    await widget.vm.$nextTick()
    expect([widget.text().includes('16 at once'), widget.findAll('.bg-ube-shown').length > 0, widget.find('svg text.fill-ube-shown').text()])
      .toStrictEqual([false, true, expect.stringMatching(/^closed \d/u)])
  })

  test('draws narrower blocks and lanes on a phone', async () => {
    const resize     = resizing()
    const { widget } = shown()
    await resize(360)
    const narrow = Number(widget.find('svg').attributes('height'))
    await resize(720)
    expect(narrow).toBeLessThan(Number(widget.find('svg').attributes('height')))
  })
})
