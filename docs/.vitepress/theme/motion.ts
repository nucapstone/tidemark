import {
  type MaybeComputedElementRef, useElementVisibility, usePreferredReducedMotion, useTimeoutFn, useTransition
} from '@vueuse/core'
import { type ComputedRef, type MaybeRefOrGetter, type Ref, computed, onMounted, onUnmounted, watch } from 'vue'

import { CURVE, DURATIONS } from '../lib/shared/timing.ts'

/**
 * Whether a widget is folding its view away, and the two ways to make a change.
 */
export interface Folding {
  fold    : (change: () => void) => void
  folding : Readonly<Ref<boolean>>
  settle  : (change: () => void) => void
}

/**
 * Runs a drawing on the browser's clock from the moment it is mounted until it
 * is taken off the page, and holds it wherever it stands for as long as a
 * reader prefers reduced motion or its plate is scrolled off the screen. A
 * reader who prefers reduced motion from the start keeps the resting frame the
 * drawing was rendered with.
 *
 * Args:
 *   driven : What starts and stops the clock, or nothing where there is no
 *     drawing to drive.
 *   plate  : The element the drawing is painted on, where the drawing holds
 *     while that element is off the screen. The clock runs from the mount until
 *     the plate is first seen off it.
 */
export function useDriven(
  driven : () => { start: () => void, stop: () => void } | undefined,
  plate? : MaybeComputedElementRef
): void {
  const motion = usePreferredReducedMotion()
  const shown  = useElementVisibility(plate, { initialValue: true })
  const moving = (): boolean => shown.value && motion.value !== 'reduce'
  onMounted(() => {
    const drive = driven()
    if (!drive) return
    watch(moving, now => now ? drive.start() : drive.stop(), { immediate: true })
    onUnmounted(drive.stop)
  })
}

/**
 * Whether a widget is folding its view away, beside two ways to make a change.
 * `fold` makes it once the site's fade duration has run, or at once for a
 * reader who prefers reduced motion, and `settle` makes it at once and drops
 * any change still waiting on a fold.
 */
export function useFolding(): Folding {
  const motion = usePreferredReducedMotion()
  const timer  = useTimeoutFn((change: () => void) => { change() }, DURATIONS.fade, { immediate: false })
  const settle = (change: () => void): void => {
    timer.stop()
    change()
  }
  return {
    fold    : change => { if (motion.value === 'reduce') settle(change); else timer.start(change) },
    folding : timer.isPending,
    settle
  }
}

/**
 * A value that settles on `source` each time it changes, over `duration` and
 * along the site's glide, landing at once for a reader who prefers reduced
 * motion and wherever `gliding` reads false.
 */
export function useSettled<T>(
  source   : MaybeRefOrGetter<T>,
  gliding  : () => boolean = () => true,
  duration : number = DURATIONS.settle
): ComputedRef<T> {
  const motion = usePreferredReducedMotion()
  return useTransition(source, {
    disabled : computed(() => motion.value === 'reduce' || !gliding()),
    duration,
    easing   : CURVE
  })
}
