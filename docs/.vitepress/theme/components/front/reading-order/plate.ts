import { useMemoize } from '@vueuse/core'
import { type VNode, type VNodeArrayChildren, defineAsyncComponent, h } from 'vue'

import type { Front }             from '../../../../lib/shared/site/content-schemas.ts'
import { of }                     from '../../../../lib/shared/drawing/paint.ts'
import { PLATES }                 from '../../../../lib/shared/front/plate/schemas.ts'
import records                    from '../../../../lib/rendered/records.json' with { type: 'json' }
import { SECTIONS, type Section } from '../../../../lib/shared/site/registries.ts'
import * as sketches              from '../../../../lib/shared/drawing/sketches.ts'
import { sum }                    from '../../network/ways.ts'

/**
 * The analysis graph as the `methods` plate shows it, loaded only once a
 * reader reaches that section.
 */
const Graphed = defineAsyncComponent(async () => {
  const drawn = await sketches.graphSketch()
  return () => h('div', { class: ['tm-reading-sketch', 'tm-reading-methods'], innerHTML: drawn })
})
/**
 * Each cut drawing, written once however often a reader comes back to it.
 */
const SKETCHED = useMemoize(sketches.sketchOf)

/**
 * What the plate says beneath a section's drawing, meaning the section's number
 * and name ahead of what it holds today.
 */
const captionOf = (section: Section, index: number): VNodeArrayChildren => [
  h('span', { class: 'tm-caps' }, [
    h('span', { class: 'tm-reading-named' }, numbered(index)),
    ` · ${section.label} · Today`
  ]),
  section.today
]

/**
 * What the plate beside the staff shows for a section, which is the sum the
 * background is built on, the drawing a section opens on, the record its
 * reference opens on, or the code block its setup opens on, rendered as the
 * site renders every code block, so VitePress's own click handler copies it.
 */
function drawingOf(section: Section['slug'], front: Front): VNode {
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
      h('b', {}, PLATES.reference.record),
      h('dl', {}, Object.entries(records[PLATES.reference.record]).flatMap(([field, holds]) =>
        [h('dt', {}, field), h('dd', {}, holds)]))
    ])
  }
  return h('div', { class: 'tm-reading-terminal', innerHTML: front.setup })
}

/**
 * One layer of the plate for the section at `index`, stacked in place over the
 * others, shown and reachable only while its section is the one reached, and
 * named by its section so the plate's handover finds it.
 */
export const layerOf = (index: number, at: number, held: VNode): VNode => h('div', {
  class          : ['tm-reading-layer', { 'tm-reading-shown': index === at }],
  'data-section' : index,
  inert          : index !== at
}, [held])

/**
 * A section's number, as the staff paints it in two figures.
 */
export const numbered = (index: number): string => String(index + 1).padStart(2, '0')

/**
 * The plate's two stacks, the drawing of every section a reader has reached
 * and the caption of every section, each stack holding its layers in one
 * place so the plate never moves as a layer shows, with the section at `at`
 * shown in both. The captions rest on a datum drawn as the staff's is, so one
 * datum runs under the staff and the plate.
 */
export const stacksOf = (at: number, reached: ReadonlySet<number>, front: Front): VNode[] => [
  h('div', { class: 'tm-reading-stack' }, SECTIONS.flatMap((section, index) => reached.has(index)
    ? [layerOf(index, at, drawingOf(section.slug, front))]
    : [])),
  h('div', { class: 'tm-reading-stack tm-reading-told' }, [
    ...SECTIONS.map((section, index) =>
      layerOf(index, at, h('p', { class: 'tm-reading-today' }, captionOf(section, index)))),
    h('svg', { 'aria-hidden': 'true', class: 'tm-reading-footing' }, [
      h('line', { class: of('datum'), x1: 0, x2: '100%', y1: 1, y2: 1 })
    ])
  ])
]
