import { usePreferredReducedMotion }     from '@vueuse/core'
import { onMounted, onUnmounted, watch } from 'vue'

/**
 * Runs a drawing on the browser's clock from the moment it is mounted until
 * it is taken off the page, and holds it wherever it stands for as long as a
 * reader prefers reduced motion. A reader who prefers it from the start keeps
 * the resting frame the drawing was rendered with.
 *
 * Args:
 *   driven : What starts and stops the clock, or nothing where there is no
 *     drawing to drive.
 */
export function useDriven(driven: () => { start: () => void, stop: () => void } | undefined): void {
  const motion = usePreferredReducedMotion()
  onMounted(() => {
    const drive = driven()
    if (!drive) return
    watch(motion, wanted => wanted === 'reduce' ? drive.stop() : drive.start(), { immediate: true })
    onUnmounted(drive.stop)
  })
}
