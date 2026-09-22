import { onMounted, onUnmounted } from 'vue'

/**
 * Runs a drawing on the browser's clock from the moment it is mounted until
 * it is taken off the page, and never for a reader who asks for reduced
 * motion, who keeps the resting frame the drawing was rendered with.
 *
 * Args:
 *   driven : What starts and stops the clock, or nothing where there is no
 *     drawing to drive.
 */
export function useDriven(driven: () => { start: () => void, stop: () => void } | undefined): void {
  onMounted(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const drive = driven()
    if (!drive) return
    drive.start()
    onUnmounted(drive.stop)
  })
}
