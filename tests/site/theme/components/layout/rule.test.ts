// @vitest-environment happy-dom
import { mount }                            from '@vue/test-utils'
import { useSidebarControl }                from 'vitepress/dist/client/theme-default/composables/sidebar.js'
import { afterAll, beforeEach, describe, expect, vi } from 'vitest'
import { nextTick }                         from 'vue'

import { SidebarRule }         from '../../../../../docs/.vitepress/theme/components/layout/rule.tsx'
import { after, asking, test } from '../../../common/harness/mounting.ts'

/**
 * Whether the rule stands on screen, which a browser reads through an
 * intersection observer that happy-dom never fires.
 */
const shown = vi.hoisted(() => ({ value: false }))

vi.hoisted(() => vi.resetModules())
vi.mock('@vueuse/core', async original => {
  const vue = await import('vue')
  const on  = vue.ref(false)
  Object.defineProperty(shown, 'value', { get: () => on.value, set: (seen: boolean) => { on.value = seen } })
  return { ...await original<typeof import('@vueuse/core')>(), useElementVisibility: () => on }
})

// The theme's sidebar module reads the VitePress client, which only a VitePress build provides, so the test keeps
// the one open state the theme's Menu and the rule share, as that module does.
vi.mock('vitepress/dist/client/theme-default/composables/sidebar.js', async () => {
  const vue    = await import('vue')
  const isOpen = vue.ref(false)
  return {
    useSidebarControl: () => ({
      close  : () => { isOpen.value = false },
      isOpen : isOpen,
      open   : () => { isOpen.value = true },
      toggle : () => { isOpen.value = !isOpen.value }
    })
  }
})

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('@vueuse/core')
  vi.doUnmock('vitepress/dist/client/theme-default/composables/sidebar.js')
  vi.resetModules()
})

/**
 * Presses what `selector` finds on the page, as a pointer does, and lets the
 * page settle.
 */
const press = async (selector: string) => {
  const at = document.querySelector(selector)!
  at.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  at.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await after(0)
}

/**
 * The rule mounted on the page beside a sidebar holding its navigation and
 * a heading outside both, as the default theme's layout sets them.
 */
const ruled = () => {
  document.body.innerHTML = '<aside class="VPSidebar"><nav id="VPSidebarNav" tabindex="-1"><a href="/">Overview</a></nav></aside><h1>Outside</h1>'
  return mount(SidebarRule, { attachTo: document.body })
}

beforeEach(() => {
  shown.value = false
  useSidebarControl().close()
})

describe('the rule that brings a splash’s sidebar over', () => {
  test('names itself by what a press does, and a press opens the sidebar and moves focus into it', async () => {
    shown.value = true
    const rule  = ruled()
    expect([rule.attributes('aria-label'), rule.attributes('aria-expanded')]).toStrictEqual(['Show sidebar', 'false'])
    await rule.trigger('click')
    await nextTick()
    expect([rule.attributes('aria-label'), rule.attributes('aria-expanded')]).toStrictEqual(['Hide sidebar', 'true'])
    expect(document.activeElement?.id).toBe('VPSidebarNav')
  })

  test('closes the sidebar on a second press, bringing focus back to the rule from inside the sidebar', async () => {
    shown.value = true
    const rule  = ruled()
    await rule.trigger('click')
    await nextTick()
    await rule.trigger('click')
    await nextTick()
    expect([useSidebarControl().isOpen.value, document.activeElement]).toStrictEqual([false, rule.element])
  })

  test('closes the sidebar on a press outside it, and leaves it open on a press inside it', async () => {
    shown.value = true
    ruled()
    useSidebarControl().open()
    await press('#VPSidebarNav a')
    expect(useSidebarControl().isOpen.value).toBe(true)
    await press('h1')
    expect(useSidebarControl().isOpen.value).toBe(false)
  })

  test('leaves the sidebar the theme’s Menu opened alone while the rule stands off screen', async () => {
    ruled()
    useSidebarControl().open()
    document.querySelector('h1')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await after(0)
    expect(useSidebarControl().isOpen.value).toBe(true)
    expect(document.activeElement?.id).not.toBe('VPSidebarNav')
  })
})

describe('the peek a splash’s sidebar gives on arrival', () => {
  test('marks the sidebar wiggling once, as the rule first shows, until the motion ends', async () => {
    const rule  = ruled()
    await nextTick()
    expect(rule.attributes('data-wiggling')).toBeUndefined()
    expect(rule.attributes('data-settled')).toBeUndefined()
    shown.value = true
    await nextTick()
    expect(rule.attributes('data-wiggling')).toBe('true')
    expect(rule.attributes('data-settled')).toBe('true')
    await rule.trigger('animationend')
    shown.value = false
    await nextTick()
    shown.value = true
    await nextTick()
    expect(rule.attributes('data-wiggling')).toBeUndefined()
  })

  test('waits to mark the sidebar wiggling until the page’s tab comes to the front', async () => {
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const rule   = ruled()
    shown.value  = true
    await nextTick()
    expect(rule.attributes('data-wiggling')).toBeUndefined()
    expect(rule.attributes('data-settled')).toBeUndefined()
    hidden.mockRestore()
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(rule.attributes('data-wiggling')).toBe('true')
  })

  test('never marks the sidebar wiggling for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const rule  = ruled()
    shown.value = true
    await nextTick()
    expect(rule.attributes('data-wiggling')).toBeUndefined()
    expect(rule.attributes('data-settled')).toBe('true')
  })
})
