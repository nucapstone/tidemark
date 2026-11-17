import type { Point }                from '@tidemark/kit/drawing'
import { type Ref, ref, shallowRef } from 'vue'

import * as found   from '../../lib/shared/findings/traces.ts'
import { pressing } from './cards.tsx'

/**
 * The middle of the last mark a reader pressed in a Findings figure, in the
 * window's pixels, which the page's filter reads to send a dot from it into
 * its key.
 */
export const LAUNCH = shallowRef<Point | null>(null)
/**
 * The pass every figure on the offsets page shows, under its cycle and pass.
 */
export const PASS = ref(found.OPENS.key)
/**
 * The classes every mark a press picks the page's gauge or pass by takes, the
 * pointer over it and, while the keyboard's focus stands on it, a stroke in
 * the link's color about its first part, the area a press lands in.
 */
export const PICKING = 'cursor-pointer outline-none focus-visible:[&>:first-child]:stroke-link '
                     + 'focus-visible:[&>:first-child]:stroke-2'
/**
 * The gauge every Findings figure shows, held once for the site, so the
 * page's filter and a press on a gauge in any figure move every figure at
 * once.
 */
export const STATION = ref(found.OPENS_AT)

/**
 * What a mark setting `held` to `value` takes in any Findings figure, read
 * out as `label` and pressed while `held` stands on `value`, so a press or
 * Enter or the space bar sets it for every figure.
 */
const picking = (held: Ref<string>, value: string, label: string): Record<string, unknown> => ({
  ...pressing(held.value === value, label, (event: Event) => { pick(held, value, event) }),
  class: PICKING
})

/**
 * What a mark naming the pass `key`, its cycle and pass, takes, read out as
 * `label`, so a press picks the pass for every figure, the Tab key stopping on
 * it where it is the pass `stop` of its run of pass marks.
 */
export const passOf = (key: string, label: string, stop: string): Record<string, unknown> =>
  ({ ...picking(PASS, key, label), 'data-pass': key, 'tabindex': key === stop ? 0 : -1 })

/**
 * Sets `held` to `value` for every figure, and `LAUNCH` at the middle of the
 * mark `event` pressed.
 */
export function pick(held: Ref<string>, value: string, event: Event): void {
  const box    = (event.currentTarget as Element).getBoundingClientRect()
  LAUNCH.value = [box.left + box.width / 2, box.top + box.height / 2]
  held.value   = value
}

/**
 * What a mark naming the gauge `station` takes, read out as `label`, so a
 * press picks the gauge for every figure.
 */
export const pickOf = (station: string, label: string): Record<string, unknown> =>
  ({ ...picking(STATION, station, label), 'data-station': station })
