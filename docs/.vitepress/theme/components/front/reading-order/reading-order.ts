import { useMemoize }                           from '@vueuse/core'
import { type DefaultTheme, useData, withBase } from 'vitepress'
import { type VNode, defineAsyncComponent, defineComponent, h, ref } from 'vue'

import { FRONT_KEY, type Front }  from '../../../../lib/shared/site/content-schemas.ts'
import records                    from '../../../../lib/rendered/records.json' with { type: 'json' }
import { SECTIONS, type Section } from '../../../../lib/shared/site/registries.ts'
import { openerOf }               from '../../../../lib/shared/site/routes.ts'
import * as sketches              from '../../../../lib/shared/drawing/sketches.ts'
import { useRising }              from './rising.ts'
import { sum }                    from '../../network/ways.ts'

type Opener = ReturnType<typeof openerOf>

interface Reaching {
  onFocus      : () => void
  onMouseenter : () => void
  onMouseleave : () => void
}

/**
 * The analysis graph as the Methods plate shows it, loaded only once a reader
 * reaches that section.
 */
const Graphed = defineAsyncComponent(async () => {
  const drawn = await sketches.graphSketch()
  return () => h('div', { class: ['tm-reading-sketch', 'tm-reading-methods'], innerHTML: drawn })
})
const RECORD = 'CoopsStation'
/**
 * The water's three strokes, its fill, the faint line under its surface, and
 * the surface itself, in the order the water is drawn.
 */
const POURED = ['body', 'under', 'line'] as const
/**
 * Each cut drawing, written once however often a reader comes back to it.
 */
const SKETCHED = useMemoize(sketches.sketchOf)

/**
 * What the plate beside the staff shows for a section, which is the sum the
 * background is built on, the drawing a section opens on, the record its
 * reference opens on, or the code block its setup opens on, rendered as the
 * site renders every code block, so VitePress's own click handler copies it.
 */
function plateOf(section: Section['slug'], front: Front): VNode {
  if (section === 'background') {
    return h('div', { class: ['tm-reading-sketch', 'tm-reading-background'] }, [sum()])
  }
  if (sketches.sketched(section)) {
    return h('div', {
      class     : ['tm-reading-sketch', `tm-reading-${section}`],
      inert     : true,
      innerHTML : SKETCHED(section)
    })
  }
  if (section === 'methods') return h(Graphed)
  if (section === 'reference') {
    return h('div', { class: 'tm-reading-record' }, [
      h('b', {}, RECORD),
      h('dl', {}, Object.entries(records[RECORD]).flatMap(([field, holds]) =>
        [h('dt', {}, field), h('dd', {}, holds)]))
    ])
  }
  return h('div', { class: 'tm-reading-terminal', innerHTML: front.setup })
}

/**
 * One rung of the staff, a link that states its section's number and name, its
 * question, and the page it opens on, and raises the water as a reader reaches
 * for it through the handlers `reaching` gives it.
 */
const rungOf = (section: Section, index: number, opener: Opener, reaching: Reaching): VNode =>
  h('a', { class: 'tm-reading-rung', href: withBase(opener.link), ...reaching }, [
    h('span', { class: 'tm-caps' }, `${String(index + 1).padStart(2, '0')} · ${section.label}`),
    h('span', { class: 'tm-reading-asks' }, section.asks),
    h('span', { class: 'tm-reading-opens' }, opener.title)
  ])

/**
 * The reading order as a tide staff read upward from its datum, one rung per
 * section, with the water behind the rungs raised to whichever one a reader
 * points at or tabs to, and a plate beside it showing that section's drawing
 * and what it holds today. A phone sets the plate aside.
 */
export const ReadingOrder = defineComponent({
  name: 'ReadingOrder',

  setup() {
    const { frontmatter, theme }         = useData()
    const at                             = ref(0)
    const staff                          = ref<HTMLElement>()
    const water                          = ref<SVGSVGElement>()
    const { ladder, leave, reach, rest } = useRising(staff, water, at)

    return (): VNode => {
      const sidebar = theme.value.sidebar as DefaultTheme.SidebarMulti
      const shown   = SECTIONS[at.value]!
      // The staff stands in a bubble rather than laying one, since its water and ladder sit on its edge.
      return h('div', { class: 'tr tm-reading' }, [
        h('div', { class: 'tm-bubble tm-reading-held' }, [
          h('div', { class: 'tm-reading-staff', ref: staff }, [
            h('svg', { 'aria-hidden': 'true', class: 'tm-reading-water', ref: water }, POURED.map(part =>
              h('path', { class: `tm-reading-${part}` }))),
            h('svg', { 'aria-hidden': 'true', class: 'tm-reading-ladder', innerHTML: ladder.value }),
            h('ol', { class: 'tm-reading-rungs' }, SECTIONS.map((section, index) =>
              h('li', { class: ['tm-reading-row', { 'tm-reading-on': index === at.value }] }, [
                rungOf(section, index, openerOf(sidebar, section.slug), {
                  onFocus      : () => reach(index),
                  onMouseenter : () => rest(index),
                  onMouseleave : leave
                })
              ]))),
            h('p', { class: 'tm-caps tm-reading-datum' }, 'Datum · read upward')
          ])
        ]),
        h('div', { class: 'tm-bubble tm-reading-plate' }, [
          plateOf(shown.slug, frontmatter.value[FRONT_KEY] as Front),
          h('p', { class: 'tm-reading-today' }, [h('span', { class: 'tm-caps' }, 'Today'), shown.today])
        ])
      ])
    }
  }
})
