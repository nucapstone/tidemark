import { test as base, vi }                       from 'vitest'
import { type Component, createApp, h, nextTick } from 'vue'

interface Mounted {
  fire    : (at: Element, sent: Event | string) => Promise<void>
  host    : HTMLElement
  unmount : () => void
}

/**
 * Mounts a component into the page the way the site does, handing back the
 * element it was mounted into beside a way to send it an event and wait for the
 * render that follows, and a way to take it off the page again.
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
): Mounted {
  const host = document.createElement('div')
  const app  = createApp({ render: () => h(component, props, slots) })
  document.body.append(host)
  app.mount(host)

  return {
    fire    : async (at, sent) => {
      at.dispatchEvent(typeof sent === 'string' ? new Event(sent, { bubbles: true }) : sent)
      await nextTick()
    },
    host    : host,
    unmount : () => { app.unmount() }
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

/** Runs every frame the moment it is asked for, where the stopped clock would hold it back. */
export const drawnAtOnce = (): void => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => { run(0) })
}
