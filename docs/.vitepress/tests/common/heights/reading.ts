import type { VueWrapper } from '@vue/test-utils'
import { vi }              from 'vitest'
import { nextTick }        from 'vue'

import { stepOn } from '../harness/controls.ts'

/**
 * The readout's figure, then the bootstrap's reach beneath it.
 */
export const readOf = (widget: VueWrapper): string[] => widget.get('[aria-busy]').findAll('p').map(line => line.text())

/**
 * The words the drawing gives a screen reader, naming the radius.
 */
export const describedOf = (widget: VueWrapper): string => widget.get('svg[role=img]').attributes('aria-label')!

/**
 * A height to three places as the readout writes it.
 */
export const meters = (height: number): string => `${height.toFixed(3).replace('-', '−')} m`

/**
 * Runs every timer the page has set, the widget's wait before it reduces the
 * pass again among them, then waits for the widget to draw what it reduced.
 */
export async function reducing(): Promise<void> {
  vi.runOnlyPendingTimers()
  await nextTick()
}

/**
 * Presses `key` on the slider named `label`, then waits for the widget to
 * reduce the pass again.
 */
export async function stepped(widget: VueWrapper, label: string, key: string): Promise<void> {
  await stepOn(widget.get(`[role=slider][aria-label='${label}']`), key)
  await reducing()
}
