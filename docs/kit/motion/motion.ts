import {
  type EasingFunction,
  type MaybeComputedElementRef,
  type RemovableRef,
  createGlobalState,
  defaultDocument,
  useElementVisibility,
  useLocalStorage,
  usePreferredReducedMotion,
  useTimeoutFn,
  useTransition
} from '@vueuse/core'
import {
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
  computed,
  onMounted,
  onUnmounted,
  watch
} from 'vue'

import { CURVE, DURATIONS } from '../drawing/timing.ts'

/**
 * Whether a reader has asked the site's drawings to hold or to play.
 */
type Choice = 'paused' | 'playing'

/**
 * Whether a widget is folding its view away, and the two ways to make a change.
 */
export interface Folding {
  fold    : (change: () => void) => void
  folding : Readonly<Ref<boolean>>
  settle  : (change: () => void) => void
}

/**
 * Whether the site's moving drawings hold where they stand, the reader's own
 * choice that decides it once they have made one, and what turns it the
 * other way.
 */
export interface Motion {
  choice : RemovableRef<Choice | null>
  paused : ComputedRef<boolean>
  toggle : () => void
}

/**
 * Where the browser keeps the reader's choice.
 */
export const MOTION_KEY = 'tidemark-motion'

/**
 * The attribute the page's root carries while the site's drawings hold, which
 * every sheet that holds an animation reads.
 */
export const PAUSED = 'data-paused'

/**
 * Whether the site's moving drawings hold where they stand, which every
 * drawing and the switch in the bar share. The reader's own choice decides it
 * once they have made one, kept in the browser so it holds from page to page,
 * and their system's reduced-motion setting decides it until then. The choice
 * is read once the first component asking for it mounts, and until then the
 * reduced-motion setting decides. The page's root carries `PAUSED` while the
 * drawings hold.
 */
export const useMotion = createGlobalState((): Motion => {
  const motion = usePreferredReducedMotion()
  const choice = useLocalStorage<Choice | null>(MOTION_KEY, null, { initOnMounted: true })
  const paused = computed(() => choice.value ? choice.value === 'paused' : motion.value === 'reduce')
  watch(paused, held => defaultDocument?.documentElement.toggleAttribute(PAUSED, held), { immediate: true })
  return {
    choice : choice,
    paused : paused,
    toggle : () => { choice.value = paused.value ? 'playing' : 'paused' }
  }
})

/**
 * Runs a drawing on the browser's clock from the moment it is mounted until it
 * is taken off the page, and holds it wherever it stands for as long as the
 * site's drawings are paused or its plate is scrolled off the screen, playing
 * it on from there once neither holds. A reader who prefers reduced motion
 * meets the drawings paused, so they keep the resting frame each drawing was
 * rendered with until they press play.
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
  const { paused } = useMotion()
  const shown      = useElementVisibility(plate, { initialValue: true })
  const moving     = (): boolean => shown.value && !paused.value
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
 * along `easing`, the site's glide unless named, landing at once for a reader
 * who prefers reduced motion and wherever `gliding` reads false.
 */
export function useSettled<T>(
  source   : MaybeRefOrGetter<T>,
  gliding  : () => boolean = () => true,
  duration : number = DURATIONS.settle,
  easing   : EasingFunction | typeof CURVE = CURVE
): ComputedRef<T> {
  const motion = usePreferredReducedMotion()
  return useTransition(source, {
    disabled : computed(() => motion.value === 'reduce' || !gliding()),
    duration,
    easing
  })
}
