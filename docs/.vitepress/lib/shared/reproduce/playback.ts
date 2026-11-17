import { useMotion }     from '@tidemark/kit/motion'
import { useIntervalFn } from '@vueuse/core'
import { type ShallowRef, computed, onMounted, shallowRef, triggerRef, watch } from 'vue'

import { COLS }              from './script.ts'
import { Screen, type Tape } from './tty.ts'

/**
 * How a tape plays: the columns its screen holds and the milliseconds
 * between two redraws.
 */
export interface Playback {
  cols  : number
  every : number
}

/**
 * The way a tape plays on the site.
 */
const PLAYBACK: Playback = { cols: COLS, every: 40 }

/**
 * Plays the tape `taped` writes once the component mounts, each chunk as
 * long after the start as it lands, on a screen that rests on its last
 * chunk, or shows the last screen at once while the site's drawings hold,
 * which `taped` reads as `still`. Plays it again from the start whenever
 * what `taped` reads changes.
 */
export function usePlayed(
  taped    : (still: boolean) => Tape,
  playback : Playback = PLAYBACK
): Readonly<ShallowRef<Screen>> {
  const { paused }        = useMotion()
  const screen            = shallowRef(new Screen(playback.cols))
  const tape              = computed(() => taped(paused.value))
  let next                = 0
  let begun               = 0
  const { pause, resume } = useIntervalFn(() => {
    const now    = performance.now() - begun
    const chunks = tape.value
    while (next < chunks.length && chunks[next]![0] <= now) screen.value.feed(chunks[next++]![1])
    triggerRef(screen)
    if (next >= chunks.length) pause()
  }, playback.every, { immediate: false })
  const play = (): void => {
    pause()
    screen.value = paused.value ? Screen.of(tape.value, playback.cols) : new Screen(playback.cols)
    next         = 0
    begun        = performance.now()
    if (!paused.value) resume()
  }
  onMounted(play)
  watch(tape, play)
  return screen
}
