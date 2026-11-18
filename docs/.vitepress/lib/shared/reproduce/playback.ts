import { useMotion }     from '@tidemark/kit/motion'
import { useIntervalFn } from '@vueuse/core'
import { type Ref, type ShallowRef, computed, onMounted, shallowRef, triggerRef, watch } from 'vue'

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
 * A tape as it plays: what plays it again from the start, whether it is
 * playing, and its screen.
 */
export interface Played {
  again   : () => void
  playing : Readonly<Ref<boolean>>
  screen  : Readonly<ShallowRef<Screen>>
}

/**
 * The way a tape plays on the site.
 */
export const PLAYBACK: Playback = { cols: COLS, every: 40 }

/**
 * Plays the tape `taped` writes once the component mounts and while `going`
 * holds, each chunk as long after the start as it lands, holding where it
 * stands while `going` does not and playing on from there once it does, on
 * a screen that rests on its last chunk. While the site's drawings hold,
 * which `taped` reads as `still`, it shows the last screen at once. Plays it
 * again from the start whenever what `taped` reads changes, and on `again`.
 */
export function usePlayed(
  taped    : (still: boolean) => Tape,
  going    : () => boolean = () => true,
  playback : Playback = PLAYBACK
): Played {
  const { paused }                  = useMotion()
  const screen                      = shallowRef(new Screen(playback.cols))
  const tape                        = computed(() => taped(paused.value))
  let next                          = 0
  let begun                         = 0
  let held                          = 0
  const { isActive, pause, resume } = useIntervalFn(() => {
    const now    = performance.now() - begun
    const chunks = tape.value
    while (next < chunks.length && chunks[next]![0] <= now) screen.value.feed(chunks[next++]![1])
    triggerRef(screen)
    if (next >= chunks.length) pause()
  }, playback.every, { immediate: false })
  const go = (): void => {
    if (!going() || next >= tape.value.length) return
    begun = performance.now() - held
    resume()
  }
  const play = (): void => {
    pause()
    screen.value = paused.value ? Screen.of(tape.value, playback.cols) : new Screen(playback.cols)
    next         = paused.value ? tape.value.length : 0
    held         = 0
    go()
  }
  watch(going, now => {
    if (now) go()
    else if (isActive.value) {
      held = performance.now() - begun
      pause()
    }
  })
  onMounted(play)
  watch(tape, play)
  return { again: play, playing: isActive, screen }
}
