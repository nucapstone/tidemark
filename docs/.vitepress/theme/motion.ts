import { type MaybeComputedElementRef, useElementVisibility, usePreferredReducedMotion } from '@vueuse/core'
import { onMounted, onUnmounted, watch } from 'vue'

/**
 * Runs a drawing on the browser's clock from the moment it is mounted until
 * it is taken off the page, and holds it wherever it stands for as long as a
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
