import { useMemoize }                                       from '@vueuse/core'
import { withBase }                                         from 'vitepress'
import { type VNode, h, onMounted, shallowReactive, watch } from 'vue'

import loaders from 'virtual:tidemark-plates'

import type { SectionPage, SectionPlate } from '../../../../lib/shared/front/plate/schemas.ts'
import { SECTIONS, type Section }         from '../../../../lib/shared/site/registries.ts'
import { layerOf }                        from './plate.ts'

/**
 * Loads a section's plate, once however often a reader reaches its section.
 */
export const platedOf = useMemoize(async (slug: Section['slug']): Promise<SectionPlate> =>
  (await loaders[slug]!()).default as SectionPlate)

const minutes = (page: SectionPage): string => `${page.minutes} min`

/**
 * What the plate opens for a section, meaning the page its rung opens on with
 * that page's first lines, above the section's other pages, which it leaves out
 * where the section has none.
 */
const openedOf = ({ lines, opener, others }: SectionPlate, section: Section): VNode =>
  h('div', { class: 'tm-opened' }, [
    h('p', { class: 'tm-caps tm-opened-head' }, `Opens on · ${minutes(opener)}`),
    h('a', { class: 'tm-opened-title', href: withBase(opener.link) }, opener.title),
    h('div', { class: 'tm-opened-lines' }, [h('div', { class: 'tm-opened-text', innerHTML: lines })]),
    others.length === 0 ? null : h('div', { class: 'tm-opened-also' }, [
      h('p', { class: 'tm-caps tm-opened-head' }, `Also in ${section.label}`),
      ...others.map(page => h('a', { class: 'tm-opened-page', href: withBase(page.link) }, [
        h('span', {}, page.title),
        h('span', { class: 'tm-caps tm-opened-minutes' }, minutes(page))
      ]))
    ])
  ])

/**
 * The plate's stack of every opened page a reader has reached, each a layer the
 * plate's handover trades as it trades the drawings.
 */
export const openedStack = (at: number, plates: ReadonlyMap<number, SectionPlate>): VNode =>
  h('div', { class: 'tm-reading-stack tm-opened-stack' }, [...plates].map(([index, plate]) =>
    layerOf(index, at, openedOf(plate, SECTIONS[index]!))))

/**
 * Loads each section's plate once a reader reaches that section and the page is
 * mounted, so the page is served with no plate of its own and loads each one
 * only as a reader reaches it.
 *
 * Args:
 *   reached: Every section a reader has reached.
 */
export function usePlates(reached: ReadonlySet<number>): ReadonlyMap<number, SectionPlate> {
  const plates = shallowReactive(new Map<number, SectionPlate>())
  onMounted(() => {
    watch(reached, indices => {
      for (const index of indices) {
        void platedOf(SECTIONS[index]!.slug).then(plate => plates.set(index, plate))
      }
    }, { immediate: true })
  })
  return plates
}
