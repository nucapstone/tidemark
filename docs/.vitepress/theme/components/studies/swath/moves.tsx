import { type VNode, computed } from 'vue'

import type { Setting } from '../../../../lib/shared/schedule/swath.ts'
import type { Coast } from './coast.tsx'
import { signed, useBefore, useSwitched } from './switched.tsx'

/**
 * How long a run of key presses counts as one move, in milliseconds.
 */
const RUN = 1200

export type Moves = ReturnType<typeof useMoves>

/**
 * Holds the switched sum, the state before the last move, and the line that
 * names the setting moved and the gauge it changed the most, or the gauge
 * pointed at.
 */
export function useMoves(coast: Coast) {
  const switched = useSwitched(coast)
  const before   = useBefore(switched)
  const { pass } = coast
  let pressed    = 0

  /** What a setting's control takes, so a press or a run of keys marks a move. */
  const take = (setting: Setting) => ({
    onKeydownCapture: () => {
      const now = performance.now()
      if (before.moved.value !== setting || now - pressed > RUN) before.mark(setting)
      pressed = now
    },
    onPointerdownCapture: () => { before.mark(setting); switched.on[setting.key] = true }
  })

  const most = computed(() => pass.value.seats.reduce<{ change: number, title: string }>((best, seat) => {
    const change = before.change(seat.km)
    return Math.abs(change) > Math.abs(best.change) + 1e-9 ? { change, title: seat.place.title } : best
  }, { change: 0, title: '' }))

  const said = computed(() => {
    const seat = coast.reached.shown.value
    if (seat) return `${seat.place.title}, ${signed(switched.errorAt(seat.km))} now, ${signed(before.change(seat.km))} on the last move`
    const moved = before.moved.value
    if (!moved) return 'Move a slider'
    if (Math.abs(most.value.change) < 0.005) return `${moved.name}: no gauge moved`
    return `${moved.name}: most at ${most.value.title}, ${signed(most.value.change)}`
  })

  /** The line itself, two lines tall at most, so nothing below it moves. */
  const readout = (): VNode => (
    <p aria-live='polite' class='m-0 flex h-40 items-start gap-8'>
      <span class='mt-5 inline-block size-10 flex-none rounded-pill' style={{ background: before.hue.value, opacity: 0.8, transition: 'background var(--tm-time-settle) var(--tm-glide)' }} />
      <span class='caps text-ink tabular-nums'>{said.value}</span>
    </p>
  )

  return { before, pass, readout, switched, take }
}
