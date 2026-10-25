import { onMounted } from 'vue'

/**
 * The month `Date.prototype.getMonth` returns for October, counting January as
 * zero by the reader's own clock.
 */
const MONTH = 9
/**
 * The attribute the page's root carries through October, which the `october`
 * variant in `theme/tailwind/shapes.css` reads, so the season's marks show.
 */
export const OCTOBER = 'data-october'

/**
 * Marks the page's root with `OCTOBER` while the reader's own clock stands in
 * October, reading the clock once the component calling it is mounted, so the
 * page the server renders and the page the browser hydrates match.
 */
export function useOctober(): void {
  onMounted(() => document.documentElement.toggleAttribute(OCTOBER, new Date().getMonth() === MONTH))
}
