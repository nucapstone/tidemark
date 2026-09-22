import { test as base, vi }                       from 'vitest'
import { type Component, createApp, h, nextTick } from 'vue'

/**
 * Mounts a component into the page the way the site does, handing back the
 * element it was mounted into beside a way to send it an event and wait for the
 * render that follows.
 *
 * Args:
 *   component : The component under test.
 *   props     : What the page passes it.
 *   slots     : What the page writes inside it.
 */
export function mounted(
  component : Component,
  props     : Record<string, unknown> = {},
  slots     : Record<string, () => unknown> = {}
): { fire: (at: Element, sent: Event | string) => Promise<void>, host: HTMLElement } {
  const host = document.createElement('div')
  document.body.append(host)
  createApp({ render: () => h(component, props, slots) }).mount(host)

  return {
    fire: async (at, sent) => {
      at.dispatchEvent(typeof sent === 'string' ? new Event(sent, { bubbles: true }) : sent)
      await nextTick()
    },
    host
  }
}

/**
 * A stopped clock, a frame that never fires, and an empty page, which every
 * component test needs. It runs on its own, so a test names it only when it
 * wants to drive a frame itself.
 */
export const test = base.extend<{ clock: void }>({
  clock: [async ({ onTestFinished }, use) => {
    document.body.replaceChildren()
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', vi.fn())
    onTestFinished(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })
    await use()
  }, { auto: true }]
})

/** Moves the stopped clock on, and waits for whatever it closes to leave the page. */
export async function after(milliseconds: number): Promise<void> {
  vi.advanceTimersByTime(milliseconds)
  await nextTick()
}
