import { useResizeObserver, useTimeoutFn }                                    from '@vueuse/core'
import { type ComputedRef, type Ref, computed, onMounted, shallowRef, watch } from 'vue'

import { ticking }   from '../../../../lib/shared/front/frames.ts'
import { RISE }      from '../../../../lib/shared/front/schemas.ts'
import * as tide     from '../../../../lib/shared/front/tide.ts'
import { fmt }       from '../../../../lib/shared/svg.ts'
import { useDriven } from '../../../motion.ts'

/**
 * What the staff hands its rungs, meaning its ruling and each section's
 * graduation as the page has laid them out, the water's rise to a rung a
 * keyboard reaches at once, and a pointer's rest on a rung and its leaving,
 * which raise the water only after `RISE.dwell`.
 */
interface Rising {
  graduations : ComputedRef<string[]>
  ladder      : ComputedRef<string>
  leave       : () => void
  reach       : (index: number) => void
  rest        : (index: number) => void
}

/**
 * How far past a whole number of lines a row may measure and still round down
 * to it, as a share of a line, since the browser rounds each line box it lays.
 */
const SLACK = 0.01

/**
 * Where `part` stands below the top of the staff, to a fraction of a pixel,
 * since an element's `offsetTop` rounds to a whole one.
 */
const below = (staff: HTMLElement, part: Element): number =>
  part.getBoundingClientRect().top - staff.getBoundingClientRect().top

/**
 * Rounds each section's row up to whole lines of its question, so one pitch
 * rules the whole staff and every section's top edge lands on it.
 */
function lined(rows: readonly HTMLElement[], line: number): void {
  for (const row of rows) row.style.minHeight = ''
  const lines = rows.map(row => Math.ceil(row.getBoundingClientRect().height / line - SLACK))
  rows.forEach((row, index) => { row.style.minHeight = `${lines[index]! * line}px` })
}

/**
 * Where the page has laid the staff's parts out once every section's row
 * stands whole lines tall, each measured from the top of the staff itself.
 */
function laidOut(staff: HTMLElement): tide.Laid {
  const rows = [...staff.querySelectorAll<HTMLElement>('.tm-reading-row')]
  const line = Number(getComputedStyle(staff.querySelector('.tm-reading-asks')!).lineHeight.replace('px', ''))
  lined(rows, line)
  return {
    floor : below(staff, staff.querySelector('.tm-reading-datum')!),
    line  : line,
    reach : staff.querySelector('.tm-reading-number')!.getBoundingClientRect().right
      - staff.getBoundingClientRect().left,
    tops  : rows.map(row => below(staff, row)),
    width : staff.clientWidth
  }
}

/**
 * Writes one moment of the water onto the layer it is drawn on, its fill, the
 * faint line, and its surface, in the order the layer holds them.
 */
function poured(water: SVGSVGElement, drawn: tide.Waterline, width: number): void {
  const [body, under, line] = water.children
  water.style.top           = `${fmt(drawn.top)}px`
  water.setAttribute('width', fmt(width))
  water.setAttribute('height', fmt(drawn.depth))
  body?.setAttribute('d', drawn.body)
  under?.setAttribute('d', drawn.under)
  line?.setAttribute('d', drawn.line)
}

/**
 * Calls `reach` for a rung only once a pointer has rested on it for
 * `RISE.dwell`, and never for one the pointer leaves sooner.
 */
function useResting(reach: (index: number) => void): Pick<Rising, 'leave' | 'rest'> {
  let rested    = 0
  const resting = useTimeoutFn(() => { reach(rested) }, RISE.dwell * 1000, { immediate: false })
  return {
    leave : resting.stop,
    rest  : (index: number): void => {
      rested = index
      resting.start()
    }
  }
}

/**
 * Raises the water behind the staff to the top edge of whichever section `at`
 * names, on the browser's clock for as long as the staff is on the screen, and
 * straight to it while that clock stands still, as it does while the site's
 * drawings hold or the staff is off the screen. Every moment the water is drawn
 * it is handed on through `following`, once more as the page shows a newly
 * reached rung and before it paints, and the staff hands back its ruling as the
 * page has laid it out, and what a rung calls as a reader reaches for it, at
 * once from a keyboard and after a rest from a pointer.
 *
 * Args:
 *   staff     : The element the rungs and the datum stand in.
 *   water     : The layer the water is drawn on.
 *   at        : Which section the water rises to.
 *   following : What takes each moment of the water, as where it stands and
 *     the top edge it moves toward.
 */
export function useRising(
  staff     : Ref<HTMLElement | undefined>,
  water     : Ref<SVGSVGElement | undefined>,
  at        : Ref<number>,
  following : (level: tide.Level, goal: number) => void
): Rising {
  const laid            = shallowRef<tide.Laid>()
  let clock             = 0
  let level: tide.Level = { a: 0, v: 0, y: 0 }

  const goal = (): number => laid.value!.tops[at.value]!
  const draw = (): void => {
    const { floor, width } = laid.value!
    poured(water.value!, tide.waterline(level, clock, width, floor), width)
    following(level, goal())
  }
  const measure = (): void => { laid.value = laidOut(staff.value!) }
  const settle  = (): void => {
    level = { a: 0, v: 0, y: goal() }
    draw()
  }
  const clocked = ticking(seconds => {
    clock += seconds
    level  = tide.risen(level, goal(), seconds)
    draw()
  })

  useDriven(() => clocked, staff)
  useResizeObserver(staff, () => {
    measure()
    if (!clocked.active.value) settle()
  })
  onMounted(() => {
    measure()
    settle()
  })
  watch(at, () => { if (laid.value) draw() }, { flush: 'post' })

  const reach = (index: number): void => {
    at.value = index
    if (!clocked.active.value) settle()
  }
  return {
    graduations : computed(() => laid.value ? tide.graduations(laid.value) : []),
    ladder      : computed(() => laid.value ? tide.ruling(laid.value) : ''),
    reach       : reach,
    ...useResting(reach)
  }
}
