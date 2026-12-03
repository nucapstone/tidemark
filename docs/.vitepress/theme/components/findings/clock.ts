import { Grip }                 from '@tidemark/kit/controls'
import { useMotion }            from '@tidemark/kit/motion'
import { useElementVisibility } from '@vueuse/core'
import * as vue                 from 'vue'

import { ticking }         from '../../../lib/shared/drawing/frames.ts'
import { PAPER, hourWide } from '../../../lib/shared/findings/paper.ts'
import { clockOf }         from '../../../lib/shared/findings/predicted.ts'

/**
 * The hour a tide figure stands at and whether its clock plays.
 */
export interface Clock {
  readonly hour : vue.Ref<number>
  readonly mode : vue.Ref<Mode>
}

/**
 * Whether a clock plays or holds where it stands.
 */
export type Mode = (typeof MODES)[number]

/**
 * The two states a reader sets a clock to.
 */
export const MODES = ['Play', 'Hold'] as const
/**
 * The hour a clock starts at, and the hours each second of play turns it by.
 */
const TURNS = { from: 48, rate: 2.5 } as const

/**
 * A clock that turns from the moment its figure is mounted, held while the
 * site's drawings hold or `plate` is off the screen, and played or held by a
 * reader at any time.
 */
export function useClock(plate: vue.Ref<HTMLElement | undefined>): Clock {
  const hour       = vue.ref<number>(TURNS.from)
  const mode       = vue.ref<Mode>('Play')
  const { paused } = useMotion()
  const shown      = useElementVisibility(plate, { initialValue: true })
  const loop       = ticking(seconds => { hour.value += seconds * TURNS.rate })
  vue.onMounted(() => {
    vue.watch(paused, held => { mode.value = held ? 'Hold' : 'Play' }, { immediate: true })
    vue.watch(
      () => mode.value === 'Play' && shown.value,
      plays => plays ? loop.start() : loop.stop(),
      { immediate: true }
    )
  })
  return { hour, mode }
}

/**
 * The slider a reader drags the paper of `station`, `width` pixels wide, by, a
 * drag or a step of it holding its clock and turning the hour back or on.
 */
export function useTurn({ hour, mode }: Clock, station: vue.Ref<string>, width: () => number): Grip {
  const turned = vue.computed({
    get : () => hour.value,
    set : to => {
      mode.value = 'Hold'
      hour.value = to
    }
  })
  return new Grip(turned, {
    fromPointer : (event, start) => start.value - (event.clientX - start.x) / hourWide(width()),
    get label() {
      return `${station.value}: the tide in ink with the five waves’ shares stacked at the pen, `
        + 'dragged to turn the clock'
    },
    get max() { return hour.value + PAPER.span },
    min         : PAPER.span * PAPER.behind,
    pans        : true,
    step        : 1,
    valueText   : clockOf
  })
}
