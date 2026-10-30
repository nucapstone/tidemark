import PLACED                                                              from 'virtual:tidemark-placed.json'
import { dataSymbol, useData, withBase }                                    from 'vitepress'
import { type PropType, type VNode, computed, defineComponent, h, provide } from 'vue'

import type { Mark }   from '../../../lib/shared/drawing/paint.ts'
import { routeOf }     from '../../../lib/shared/sandbox/cabinet.ts'
import type { Found }  from '../../../lib/shared/sandbox/replay.ts'
import type { Visual } from '../../../lib/shared/sandbox/schemas.ts'
import { opening }     from '../openings/openings.ts'

/**
 * The mark each finding of a replay takes: a ring for a match, a struck ring
 * for a difference, a diamond for the station catalog, a square for the code
 * alone, and a dashed ring where no replay ran.
 */
const MARKS: Readonly<Record<Found['mark'], () => VNode>> = {
  catalog : () => h('path', { d: 'M8 1.8 14.2 8 8 14.2 1.8 8Z' }),
  code    : () => h('path', { d: 'M2.5 2.5h11v11h-11Z' }),
  differs : () => h('g', [h('circle', { cx: 8, cy: 8, r: 6.2 }), h('path', { d: 'M4.2 11.8 11.8 4.2' })]),
  matched : () => h('circle', { cx: 8, cy: 8, r: 6.2 }),
  none    : () => h('circle', { 'class': 'tm-cabinet-mark-dashed', 'cx': 8, 'cy': 8, 'r': 6.2 })
}
/**
 * The markup each page a drawer has read renders for each visual it places,
 * under the page's address and then the visual's key, read once and taken
 * into the site's own document, every id taken out of it, so the page parsed
 * to read it is freed.
 */
const PAGES = new Map<string, Promise<ReadonlyMap<string, Element>>>()

/**
 * Reads the markup the page at `address` renders for each visual it places,
 * as `PAGES` holds it.
 */
async function picturesAt(address: string): Promise<ReadonlyMap<string, Element>> {
  const parsed = new DOMParser().parseFromString(await (await fetch(address)).text(), 'text/html')
  return new Map([...parsed.querySelectorAll<HTMLElement>('[data-visual]')].map(drawn => {
    const copy = document.importNode(drawn, true)
    for (const each of [copy, ...copy.querySelectorAll('[id]')]) each.removeAttribute('id')
    copy.setAttribute('inert', '')
    return [drawn.dataset.visual!, copy]
  }))
}

/**
 * The mark the drawings set for the source a file is read from, painted in
 * that source's slot, which leads the file's chip.
 */
export const sourced = (source: Mark): VNode =>
  h('svg', { 'aria-hidden': 'true', 'class': 'tr tm-chip-source', 'viewBox': '0 0 12 12' }, [
    h('circle', { class: `tr-${source}`, cx: 6, cy: 6, r: 3.6 })
  ])

/**
 * One chip, in the chip the caption beneath a drawing sets a source in, which
 * names a file after the mark of the source it is read from, a release, or what
 * a replay found after the finding's own mark.
 *
 * Args:
 *   words : What the chip reads.
 *   kind  : What the chip names.
 *   href  : Where the chip links, where it links anywhere.
 *   lead  : The mark leading the chip's words, where it carries one.
 */
export function chip(words: string, kind: 'file' | 'release' | 'result', href?: string, lead?: VNode): VNode {
  return h(href === undefined ? 'span' : 'a', { class: ['tm-chip', `tm-chip-${kind}`, { 'tm-caps': kind !== 'file' }], href },
    [...lead ? [lead] : [], words])
}

/**
 * The mark a finding takes, in the finding's own hue.
 */
export const mark = (found: Found): VNode =>
  h('svg', { 'aria-hidden': 'true', 'class': `tm-cabinet-mark tm-cabinet-mark-${found.mark}`, 'viewBox': '0 0 16 16' },
    [MARKS[found.mark]()])

/**
 * The picture of a visual a drawer holds: a copy of the markup its own page
 * renders for it, read once from that page as the site serves it and held
 * still, every id taken out of it and nothing in it reaching the focus.
 *
 * Returns:
 *   The markup, or `null` where its page renders none for it.
 */
export async function pictureOf(visual: Visual): Promise<Element | null> {
  const address = withBase(routeOf({ ...visual, anchor: undefined }))
  if (!PAGES.has(address)) PAGES.set(address, picturesAt(address))
  const drawn = (await PAGES.get(address)!).get(visual.key)
  return drawn ? drawn.cloneNode(true) as Element : null
}

/**
 * Draws one visual on the glass under the page data of the page it stands on,
 * its frontmatter as the configuration serves it for that page, so a widget
 * reading its page's path or frontmatter draws as it does there.
 */
export const Placed = defineComponent({
  props: { visual: { required: true, type: Object as PropType<Visual> } },
  setup(props) {
    const data        = useData()
    const frontmatter = computed(() => PLACED[props.visual.page] ?? {})
    provide(dataSymbol, {
      ...data,
      frontmatter : frontmatter,
      page        : computed(() => ({ ...data.page.value, frontmatter: frontmatter.value, relativePath: props.visual.page }))
    })
    return () => opening(props.visual.key, { at: props.visual.page, of: props.visual.of })
  }
})
