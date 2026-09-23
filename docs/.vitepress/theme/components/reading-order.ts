import { useMemoize }                           from '@vueuse/core'
import { type DefaultTheme, useData, withBase } from 'vitepress'
import { type VNode, defineAsyncComponent, defineComponent, h, ref } from 'vue'

import { FRONT_KEY, type Front }  from '../../lib/shared/content-schemas.ts'
import records                    from '../../lib/shared/records.json' with { type: 'json' }
import { SECTIONS, type Section } from '../../lib/shared/registries.ts'
import { openerOf }               from '../../lib/shared/routes.ts'
import * as sketches              from '../../lib/shared/sketches.ts'
import { useRising }              from '../rising.ts'
import { sum }                    from './ways.ts'

type Opener = ReturnType<typeof openerOf>

/**
 * The analysis graph as the Methods plate shows it, loaded only once a reader
 * reaches that section.
 */
const Graphed = defineAsyncComponent(async () => {
  const drawn = await sketches.graphSketch()
  return () => h('div', { class: ['tm-reading-sketch', 'tm-reading-methods'], innerHTML: drawn })
})
/**
 * The title VitePress gives the copy button on every code block it renders.
 */
const COPY   = 'Copy Code'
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
 * reference opens on, or the code block its setup opens on, in the markup
 * VitePress's own click handler copies from.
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
  const { lang, lines } = front.setup
  return h('div', { class: [`language-${lang}`, 'vp-adaptive-theme', 'tm-reading-terminal'] }, [
    h('button', { class: 'copy', title: COPY }),
    h('span', { class: 'lang' }, lang),
    h('pre', { class: 'vp-code' }, [
      h('code', {}, lines.flatMap(line => ['\n', h('span', { class: 'line' }, line)]).slice(1))
    ])
  ])
}

/**
 * One rung of the staff, a link that states its section's number and name, its
 * question, and the page it opens on, and raises the water as a reader reaches
 * for it.
 */
const rungOf = (section: Section, index: number, opener: Opener, reach: () => void): VNode =>
  h('a', { class: 'tm-reading-rung', href: withBase(opener.link), onFocus: reach, onMouseenter: reach }, [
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
    const { frontmatter, theme } = useData()
    const at                     = ref(0)
    const staff                  = ref<HTMLElement>()
    const water                  = ref<SVGSVGElement>()
    const { ladder, reach }      = useRising(staff, water, at)

    return (): VNode => {
      const sidebar = theme.value.sidebar as DefaultTheme.SidebarMulti
      const shown   = SECTIONS[at.value]!
      return h('div', { class: 'tr tm-reading' }, [
        h('div', { class: 'tm-reading-staff', ref: staff }, [
          h('svg', { 'aria-hidden': 'true', class: 'tm-reading-water', ref: water }, POURED.map(part =>
            h('path', { class: `tm-reading-${part}` }))),
          h('svg', { 'aria-hidden': 'true', class: 'tm-reading-ladder', innerHTML: ladder.value }),
          h('ol', { class: 'tm-reading-rungs' }, SECTIONS.map((section, index) =>
            h('li', { class: ['tm-reading-row', { 'tm-reading-on': index === at.value }] }, [
              rungOf(section, index, openerOf(sidebar, section.slug), () => reach(index))
            ]))),
          h('p', { class: 'tm-caps tm-reading-datum' }, 'Datum · read upward')
        ]),
        h('div', { class: 'tm-reading-plate' }, [
          plateOf(shown.slug, frontmatter.value[FRONT_KEY] as Front),
          h('p', { class: 'tm-reading-today' }, [h('span', { class: 'tm-caps' }, 'Today'), shown.today])
        ])
      ])
    }
  }
})
