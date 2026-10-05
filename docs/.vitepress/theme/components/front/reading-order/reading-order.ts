import { type DefaultTheme, useData, withBase }                           from 'vitepress'
import { type Ref, type VNode, defineComponent, h, reactive, ref, watch } from 'vue'

import { FRONT_KEY, type Front }  from '../../../../lib/shared/site/content-schemas.ts'
import { SECTIONS, type Section } from '../../../../lib/shared/site/registries.ts'
import { openerOf }               from '../../../../lib/shared/site/routes.ts'
import { Handover }               from './handover.ts'
import { Locator }                from './locator.ts'
import { openedStack, usePlates } from './opened.ts'
import { numbered, stacksOf }     from './plate.ts'
import { useRising }              from './rising.ts'

type Opener = ReturnType<typeof openerOf>

interface Reaching {
  onFocus      : () => void
  onMouseenter : () => void
  onMouseleave : () => void
}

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
 * The water's three strokes, its fill, the faint line under its surface, and
 * the surface itself, in the order the water is drawn.
 */
const POURED = ['body', 'under', 'line'] as const

/**
 * One rung of the staff, a link that states its section's name, its question,
 * and the page it opens on, and raises the water as a reader reaches for it
 * through the handlers `reaching` gives it.
 */
const rungOf = (section: Section, opener: Opener, reaching: Reaching): VNode =>
  h('a', { class: 'tm-reading-rung', href: withBase(opener.link), ...reaching }, [
    h('span', { class: 'tm-caps' }, section.label),
    h('span', { class: 'tm-reading-asks' }, section.asks),
    h('span', { class: 'tm-reading-opens' }, opener.title)
  ])

/**
 * The staff, read upward from its datum, meaning its water, its ruling with a
 * graduation along each section's top edge, and one row per section holding
 * the section's number beside its rung, where the section at `at` is lit.
 */
function staffOf({ graduations, ladder, staff, water }: Staffed, at: number, rungs: readonly VNode[]): VNode {
  return h('div', { class: 'tm-reading-staff', ref: staff }, [
    h('svg', { 'aria-hidden': 'true', class: 'tm-reading-water', ref: water }, POURED.map(part =>
      h('path', { class: `tm-reading-${part}` }))),
    h('svg', { 'aria-hidden': 'true', class: 'tm-reading-ladder' }, [
      h('g', { innerHTML: ladder }),
      ...graduations.map((d, index) =>
        h('path', { class: ['tm-reading-graduation', { 'tm-reading-on': index === at }], d }))
    ]),
    h('ol', { class: 'tm-reading-rungs' }, rungs.map((rung, index) =>
      h('li', { class: ['tm-reading-row', { 'tm-reading-on': index === at }] }, [
        h('span', { 'aria-hidden': 'true', class: 'tm-reading-number' }, numbered(index)),
        rung
      ]))),
    h('p', { class: 'tm-caps tm-reading-datum' }, 'Datum · read upward')
  ])
}

/**
 * The reading order as a tide staff read upward from its datum, one rung per
 * section, with the water behind the rungs raised to whichever one a reader
 * points at or tabs to, and a plate beside it showing that section's opening
 * page and its other pages, a locator of where the section's drawing sits on
 * its page, the drawing, and what the section holds today, handed from one
 * section to the next as the water travels between their rungs. A phone sets
 * the plate aside.
 */
export const ReadingOrder = defineComponent({
  name: 'ReadingOrder',

  setup() {
    const { frontmatter, theme } = useData()
    const at                     = ref(0)
    const plate                  = ref<HTMLElement>()
    const staff                  = ref<HTMLElement>()
    const water                  = ref<SVGSVGElement>()
    const reached                = reactive(new Set([0]))
    const plates                 = usePlates(reached)
    const handover               = new Handover(plate, at)
    const locator                = new Locator(handover, plates, at)
    const rising                 = useRising(staff, water, at, (level, goal) => {
      handover.follow(level, goal)
      locator.draw()
    })
    watch(at, index => { reached.add(index) })

    return (): VNode => {
      const sidebar = theme.value.sidebar as DefaultTheme.SidebarMulti
      const rungs   = SECTIONS.map((section, index) => rungOf(section, openerOf(sidebar, section.slug), {
        onFocus      : () => rising.reach(index),
        onMouseenter : () => rising.rest(index),
        onMouseleave : rising.leave
      }))
      const staffed = { graduations: rising.graduations.value, ladder: rising.ladder.value, staff, water }
      // The staff stands in a bubble rather than laying one, since its water and ladder sit on its edge.
      return h('div', { class: 'tr tm-reading' }, [
        h('div', { class: 'tm-bubble tm-reading-held' }, [staffOf(staffed, at.value, rungs)]),
        h('div', { class: 'tm-bubble tm-reading-plate', ref: plate }, [
          openedStack(at.value, plates),
          locator.vnode(at.value),
          ...stacksOf(at.value, reached, frontmatter.value[FRONT_KEY] as Front)
        ])
      ])
    }
  }
})
