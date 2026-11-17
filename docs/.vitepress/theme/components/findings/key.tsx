import { DURATIONS, EASED, type Point, lerp, range } from '@tidemark/kit/drawing'
import { useMotion }                                  from '@tidemark/kit/motion'
import {
  defaultDocument,
  noop,
  useIntersectionObserver,
  useMounted,
  useMutationObserver,
  useTimeoutFn
} from '@vueuse/core'
import {
  type ComputedRef,
  type Ref,
  type VNode,
  Teleport,
  computed,
  onMounted,
  ref,
  shallowRef,
  watch
} from 'vue'

import { LAUNCH }                 from '../../shared/picks.ts'
import { PILL }                   from './dock.ts'
import { FOLLOWING, type Family } from './page.ts'
import { portGlyph }              from './port.tsx'

/**
 * The canvas a detail of the filter is measured on, made at the first measure.
 */
let pen: CanvasRenderingContext2D | null = null
/**
 * Every detail measured once the faces have loaded, by its words.
 */
const WIDTHS = new Map<string, number>()
/**
 * How many times a face has finished loading on the page, which a render
 * measuring a detail reads, so it measures the detail again once the faces
 * load, and whether the page is listened to for them yet.
 */
const FACED   = shallowRef(0)
let listening = false

/**
 * The detail under a gauge's name on the filter's trigger, as the custom
 * properties the page sets name its face, its size, and its tracking, in the
 * small capitals.
 */
const CAPS = { face: '--vp-font-family-mono', size: '--tm-text-11.2', tracking: '--tm-tracking-0.1' } as const

/**
 * Reads the number a length the page sets opens on, without its unit.
 */
const amount = (length: string): number => Number(length.trim().replace(/[a-z]+$/u, ''))

/**
 * Measures a detail in the small capitals under a gauge's name, at the
 * tracking they keep between letters, rounded up to a whole pixel, and again
 * once the faces load.
 *
 * Returns:
 *   The width in pixels, or 0 where no page or no canvas stands.
 */
export function capsWidth(detail: string): number {
  if (typeof document === 'undefined') return 0
  const known = WIDTHS.get(detail)
  if (known) return known
  if (!listening) document.fonts.addEventListener('loadingdone', () => { FACED.value += 1 })
  listening = true
  void FACED.value
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return 0
  const styles = getComputedStyle(document.documentElement)
  const px     = amount(styles.getPropertyValue(CAPS.size))
  const em     = amount(styles.getPropertyValue(CAPS.tracking))
  pen.font = `${px}px ${styles.getPropertyValue(CAPS.face) || 'monospace'}`
  const text = detail.toUpperCase()
  const wide = Math.ceil(pen.measureText(text).width + em * px * text.length)
  if (document.fonts.check(pen.font)) WIDTHS.set(detail, wide)
  return wide
}

/**
 * Draws the port the filter opens on for the pass the page shows, smaller in a
 * `narrow` window, drawn again only once the pass or the window changes.
 */
export const usePort = (family: Family, narrow: Ref<boolean>): ComputedRef<VNode> =>
  computed(() => {
    const [width, height] = narrow.value ? [84, 52] as const : [104, 60] as const
    return portGlyph(family.trace.value, width, height)
  })

/**
 * The figures the page's pick drives, as the selector each one's root answers.
 */
const FIGURES = FOLLOWING.map(name => `[data-visual="${name}"]`).join(', ')
/**
 * The shares of a figure's height at which the window's view of it is measured
 * again, every tenth.
 */
const TENTHS = range(0, 1, 0.1)

/**
 * Whether a node added to or taken off the page is or holds a figure the
 * page's pick drives.
 */
const holdsFigure = (node: Node): boolean => node instanceof Element && (node.matches(FIGURES) || node.querySelector(FIGURES) !== null)

/**
 * Whether a change to the page added or took off a figure the page's pick
 * drives.
 */
const movedFigure = (record: MutationRecord): boolean => [...record.addedNodes, ...record.removedNodes].some(holdsFigure)

/**
 * Finds every figure on the page the page's pick drives, in page order, as
 * each loads apart from the page, a figure's own drawing inside it carrying
 * its name too counted once with it, and which of them the reader is on, the
 * one the window shows the most of, or none where the window shows none.
 *
 * Returns:
 *   How many figures the pick drives, and the place of the one the reader
 *   is on among them, or -1.
 */
export function useReading(): { count: ComputedRef<number>, on: Ref<number> } {
  const figures = shallowRef<HTMLElement[]>([])
  const shown   = new WeakMap<Element, number>()
  const on      = ref(-1)
  const find    = (): void => {
    figures.value = [...document.querySelectorAll<HTMLElement>(FIGURES)].filter(one => !one.parentElement?.closest(FIGURES))
  }
  onMounted(find)
  useMutationObserver(() => defaultDocument?.body, records => {
    if (records.some(movedFigure)) find()
  }, { childList: true, subtree: true })
  useIntersectionObserver(figures, entries => {
    for (const entry of entries) shown.set(entry.target, entry.isIntersecting ? entry.intersectionRect.height : 0)
    const heights = figures.value.map(one => shown.get(one) ?? 0)
    const most    = Math.max(0, ...heights)
    on.value = most > 0 ? heights.indexOf(most) : -1
  }, { threshold: TENTHS })
  return { count: computed(() => figures.value.length), on }
}

/**
 * Draws a row of ticks over the page's filter, one for each of the `count`
 * figures the pick drives, the one at `on` filled, after the words naming
 * which figure the reader is on, held to the room the widest of those words
 * takes so the ticks stand still, the row seated as the page's `PILL`.
 */
export function ticksOf(count: number, on: number): VNode {
  const sets = `Sets ${count} ${count === 1 ? 'figure' : 'figures'}`
  const said = on < 0 ? sets : `Figure ${on + 1} of ${count}`
  const room = Math.max(capsWidth(sets), capsWidth(`Figure ${count} of ${count}`))
  const wide = 15 * count - 5
  return (
    <div aria-hidden='true' class='flex items-center gap-10 rounded-pill border border-rule bg-raised px-12 py-4 shadow-lift'
      data-filter='ticks' ref={PILL}>
      <span class='caps text-right text-quiet tabular-nums' style={room ? { width: `${room}px` } : undefined}>{said}</span>
      <svg class='shrink-0' height='10' viewBox={`0 0 ${wide} 10`} width={wide}>
        {Array.from({ length: count }, (_, at) => (
          <circle class='fill-transparent stroke-link stroke-1.5 duration-settle ease-glide data-on:fill-link motion-safe:transition-colors'
            cx={15 * at + 5} cy='5' data-on={at === on || undefined} r='4' />
        ))}
      </svg>
    </div>
  )
}

/**
 * How wide the dot a press sends into the filter is, in pixels, as its
 * `size-10` class draws it.
 */
const DOT = 10
/**
 * How far above the higher of its two ends the dot's curve bends, in pixels.
 */
const LIFT = 120
/**
 * The shares of its flight at which the dot's place on its curve is worked
 * out, every sixteenth, so its path between them runs close to the curve.
 */
const SHARES = range(0, 1, 1 / 16)
/**
 * Where a dot `DOT` px across flying along the curve from `from` past `bend`
 * to `to` stands at the share `u` of its flight, its middle on the curve,
 * shrinking as it goes and gone as it lands.
 */
const flownAt = (u: number, from: Point, bend: Point, to: Point): Keyframe => {
  const [x, y] = ([0, 1] as const).map(axis => lerp(lerp(from[axis], bend[axis], u), lerp(bend[axis], to[axis], u), u) - DOT / 2)
  return { offset: u, opacity: u === 1 ? 0 : 1, transform: `translate(${x}px, ${y}px) scale(${1 - 0.4 * u})` }
}

/**
 * Sends a dot along a curve from the mark a reader last pressed in a figure
 * into the middle of the `key`'s mark, which lights as the dot lands and
 * goes out a pulse later. Where the site's motion is paused, the key
 * lights at the press with no dot.
 *
 * Returns:
 *   What draws the dot on the page once it mounts, and whether the key
 *   stands lit.
 */
export function useFlight(key: () => Element | null | undefined): { drawn: () => VNode | null, lit: Ref<boolean> } {
  const { paused } = useMotion()
  const dot        = ref<HTMLElement>()
  const lit        = ref(false)
  const mounted    = useMounted()
  const out        = useTimeoutFn(() => { lit.value = false }, DURATIONS.pulse, { immediate: false })
  const land       = (): void => { lit.value = true; out.start() }
  let flying: Animation | undefined
  watch(LAUNCH, from => {
    const box = key()?.getBoundingClientRect()
    if (!from || !box) return
    flying?.cancel()
    if (paused.value || !dot.value) { land(); return }
    const to: Point   = [box.left + box.width / 2, box.top + box.height / 2]
    const bend: Point = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - LIFT]
    flying = dot.value.animate(SHARES.map(u => flownAt(u, from, bend, to)), { duration: DURATIONS.travel, easing: EASED })
    flying.finished.then(land, noop)
  })
  const drawn = (): VNode | null => mounted.value
    ? (
      <Teleport to='body'>
        <div aria-hidden='true' class='pointer-events-none fixed top-0 left-0 size-10 rounded-pill bg-link opacity-0'
          data-filter='dot' ref={dot} style={{ zIndex: 'calc(var(--vp-z-index-local-nav) + 1)' }} />
      </Teleport>
    )
    : null
  return { drawn, lit }
}
