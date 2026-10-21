import { useMediaQuery, useResizeObserver }                               from '@vueuse/core'
import { type DefaultTheme, useData, withBase }                           from 'vitepress'
import { type Ref, type VNode, defineComponent, h, reactive, ref, useId } from 'vue'

import { FRONT_KEY, type Front }   from '../../../../lib/shared/site/content-schemas.ts'
import { SOUNDINGS, type Sounded } from '../../../../lib/shared/front/plate/schemas.ts'
import { type Listed, openerOf }    from '../../../../lib/shared/site/routes.ts'
import { Stack }                   from '../../../controls/stack.ts'
import { type Held, LIVE }         from './live.ts'
import { useRising }               from './rising.ts'
import * as windowing              from './window.ts'

/**
 * What the staff draws with, meaning the element its rungs and datum stand in,
 * the layer its water is drawn on, its ruling, and each section's graduation.
 */
interface Staffed {
  graduations : readonly string[]
  ladder      : string
  staff       : Ref<HTMLElement | undefined>
  water       : Ref<SVGSVGElement | undefined>
}

/**
 * Where each key a rung takes moves the water from the section at `index`,
 * where the rungs stand upward from the datum, so the up arrow reaches the
 * next section and the down arrow the one before.
 */
const MOVES: Readonly<Record<string, (index: number) => number>> = {
  ArrowDown : index => Math.max(0, index - 1),
  ArrowUp   : index => Math.min(SOUNDINGS.length - 1, index + 1),
  End       : () => SOUNDINGS.length - 1,
  Home      : () => 0
}
/**
 * The water's three strokes, its fill, the faint line under its surface, and
 * the surface itself, in the order the water is drawn.
 */
const POURED = ['body', 'under', 'line'] as const

/**
 * A section's number as its rung prints it.
 */
const numbered = (index: number): string => String(index + 1).padStart(2, '0')

/**
 * The window beside the staff, named for the section reached and described by
 * what that section holds, every section's feature standing in it at once, a
 * feature calling `hold` with where a reader's use of it leads.
 *
 * Args:
 *   opened : What the window shows, the hint read for a device that touches
 *     where `touch` holds and for one that points elsewhere.
 *   id     : What the line describing the window is named by.
 *   hold   : What takes where a section's feature leads, by its slug.
 *   touch  : Whether the reader's device only touches.
 */
function panelOf(
  opened : Omit<windowing.Opened, 'hint'>,
  id     : string,
  hold   : (slug: Sounded['slug'], held: Held) => void,
  touch  : boolean
): VNode {
  const section = SOUNDINGS[opened.at]!
  return h('div', {
    'aria-describedby' : id,
    'aria-label'       : section.label,
    'class'            : 'tm-bubble tm-soundings-panel',
    'role'             : 'region'
  }, [
    h('p', { class: 'visually-hidden', id }, section.today),
    windowing.sectionWindow({ ...opened, hint: LIVE[section.slug].hint[touch ? 'touch' : 'point'] },
      h(Stack, { class: 'tm-soundings-layers', shown: opened.at }, () => SOUNDINGS.map(({ slug }, index) =>
        h('div', { class: 'tm-soundings-layer', key: index }, [
          LIVE[slug].view(opened.plates[slug].opener, index === opened.at, now => { hold(slug, now) })
        ]))))
  ])
}

/**
 * One rung of the staff, a link that states its section's name, its question,
 * and the page it opens on, and raises the water as a reader reaches for it
 * through the handlers `reaching` gives it.
 */
const rungOf = (section: Sounded, opener: Listed, reaching: Record<string, unknown>): VNode =>
  h('a', { class: 'tm-soundings-rung', href: withBase(opener.link), ...reaching }, [
    h('span', { class: 'tm-caps' }, section.label),
    h('span', { class: 'tm-soundings-asks' }, section.asks),
    h('span', { class: 'tm-soundings-opens' }, opener.title)
  ])

/**
 * The staff, read upward from its datum, meaning its water, its ruling with a
 * graduation along each section's top edge, and one row per section holding
 * the section's number beside its rung, where the section at `at` is lit.
 */
function staffOf({ graduations, ladder, staff, water }: Staffed, at: number, rungs: readonly VNode[]): VNode {
  return h('div', { class: 'tm-soundings-staff', ref: staff }, [
    h('svg', { 'aria-hidden': 'true', 'class': 'tm-soundings-water', 'ref': water }, POURED.map(part =>
      h('path', { class: `tm-soundings-${part}` }))),
    h('svg', { 'aria-hidden': 'true', 'class': 'tm-soundings-ladder' }, [
      h('g', { innerHTML: ladder }),
      ...graduations.map((d, index) =>
        h('path', { class: ['tm-soundings-graduation', { 'tm-soundings-on': index === at }], d }))
    ]),
    h('ol', { class: 'tm-soundings-rungs' }, rungs.map((rung, index) =>
      h('li', { class: ['tm-soundings-row', { 'tm-soundings-on': index === at }] }, [
        h('span', { 'aria-hidden': 'true', 'class': 'tm-soundings-number' }, numbered(index)),
        rung
      ]))),
    h('p', { class: 'tm-caps tm-soundings-datum' }, 'Datum · read upward')
  ])
}

/**
 * Tells whether a pointer is heading for the window beside the staff, from
 * its last two places, which it takes as moving rightward while moving up or
 * down by less than twice as far.
 */
function useHeading(): (event: MouseEvent) => boolean {
  let x      = 0
  let y      = 0
  let toward = false
  return event => {
    const dx = event.clientX - x
    const dy = event.clientY - y
    if (dx !== 0 || dy !== 0) toward = dx > 0 && Math.abs(dy) < dx * 2
    x = event.clientX
    y = event.clientY
    return toward
  }
}

/**
 * What each rung takes from a reader, by its index, as the handlers its link
 * carries. The lit rung alone sits in the tab order, and the arrow keys, Home,
 * and End move the water and the focus between the rungs. A pointer raises
 * the water after a rest, a longer one while it heads for the window, and on a
 * device that only touches a first press raises the water to its rung and a
 * press on the lit rung follows its link.
 *
 * Args:
 *   at     : Which section the water stands at.
 *   rising : The staff's water.
 *   staff  : The element the rungs stand in.
 *   touch  : Whether the reader's device only touches.
 */
function useReaching(
  at     : Ref<number>,
  rising : ReturnType<typeof useRising>,
  staff  : Ref<HTMLElement | undefined>,
  touch  : Ref<boolean>
): (index: number) => Record<string, unknown> {
  const heading = useHeading()
  return index => ({
    onClick      : (event: MouseEvent) => {
      if (!touch.value || index === at.value) return
      event.preventDefault()
      rising.reach(index)
    },
    onFocus      : () => { if (index !== at.value) rising.reach(index) },
    onKeydown    : (event: KeyboardEvent) => {
      const to = MOVES[event.key]?.(index)
      if (to === undefined) return
      event.preventDefault()
      rising.reach(to)
      staff.value?.querySelectorAll<HTMLElement>('.tm-soundings-rung')[to]?.focus()
    },
    onMouseleave : rising.leave,
    onMousemove  : (event: MouseEvent) => {
      const aiming = heading(event)
      if (touch.value || index === at.value) rising.leave()
      else rising.rest(index, aiming)
    },
    tabindex     : index === at.value ? 0 : -1
  })
}

/**
 * First Soundings, a tide staff read upward from its datum with one rung per
 * section a new reader takes first, beside a browser's window open on the page
 * the lit section opens on, holding that section's own feature, which a reader
 * uses where it stands. The water behind the rungs rises to the one a reader
 * reaches. The staff spreads its rungs over the window's own height, and the
 * window stretches to the staff's, so the two stand as tall as each other. A
 * tablet sets the window under the staff, and a phone sets it aside.
 */
export const FirstSoundings = defineComponent({
  name: 'FirstSoundings',

  setup() {
    const { frontmatter, theme } = useData()
    // Read once, since following a link out of the widget changes the page data to the next page's before the widget unmounts.
    const front                  = frontmatter.value[FRONT_KEY] as Front
    const at                     = ref(0)
    const held                   = reactive<Partial<Record<Sounded['slug'], Held>>>({})
    const framed                 = ref<HTMLElement>()
    const staff                  = ref<HTMLElement>()
    const water                  = ref<SVGSVGElement>()
    const id                     = useId()
    const stacked                = useMediaQuery('(width < 60rem)')
    const touch                  = useMediaQuery('(hover: none)')
    const rising                 = useRising(staff, water, at, () =>
      stacked.value ? 0 : windowing.unstretched(framed.value!))
    const reaching               = useReaching(at, rising, staff, touch)
    useResizeObserver(framed, rising.lay)

    return (): VNode => {
      const sidebar = theme.value.sidebar as DefaultTheme.SidebarMulti
      const rungs   = SOUNDINGS.map((one, index) => rungOf(one, openerOf(sidebar, one.slug), reaching(index)))
      const staffed = { graduations: rising.graduations.value, ladder: rising.ladder.value, staff, water }
      const opened  = {
        address : front.address,
        at      : at.value,
        framed  : framed,
        held    : held[SOUNDINGS[at.value]!.slug],
        plates  : front.plates
      }
      // The staff stands in a bubble rather than laying one, since its water and ladder sit on its edge.
      return h('div', { class: 'tr tm-soundings' }, [
        h('div', { class: 'tm-bubble tm-soundings-held' }, [staffOf(staffed, at.value, rungs)]),
        panelOf(opened, `${id}-today`, (slug, now) => { held[slug] = now }, touch.value)
      ])
    }
  }
})
