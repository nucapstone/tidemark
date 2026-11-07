import { fmt }        from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import type { Pass } from '../../../../lib/shared/schedule/schedule.ts'

/**
 * A small arrow along a pass's heading, which turns with the heading since a
 * schedule widget keeps north up, filled in the classes `fill` the widget
 * hands it.
 */
export const arrowOf = (pass: Pass, fill: string): VNode => (
  <svg aria-hidden='true' class={['size-10', fill]} viewBox='0 0 12 12'>
    <path d='M6 1.2 9.6 10.4 6 8.2 2.4 10.4Z' transform={`rotate(${fmt(pass.heading)} 6 6)`} />
  </svg>
)
