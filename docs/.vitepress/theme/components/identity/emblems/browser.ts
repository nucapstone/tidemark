import { useBrowserLocation, useMounted }                           from '@vueuse/core'
import { type SlotsType, type VNode, computed, defineComponent, h } from 'vue'

import { SITE_TITLE, TAGLINE } from '../../../../lib/shared/site/constants.ts'
import { SECTIONS }            from '../../../../lib/shared/site/registries.ts'

/**
 * The page the reader is on, by its host and its path, each absent until the
 * page is mounted, since the server that renders it knows no address.
 */
interface Located {
  host?     : string
  pathname? : string
}

/**
 * The glyphs a browser's toolbar leads with, meaning back, forward, and reload,
 * each drawn on a square 16 across.
 */
const GLYPHS = ['M10 3 5 8l5 5', 'M6 3l5 5-5 5', 'M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5'] as const

/**
 * The padlock a browser's address field opens on, for a page served over
 * HTTPS, its body and its shackle drawn on a square 12 across, which `cls`
 * sizes and inks.
 */
export const lock = (cls: string): VNode => h('svg', { 'aria-hidden': 'true', 'class': cls, 'viewBox': '0 0 12 12' }, [
  h('rect', { height: 5, rx: 1.2, width: 7, x: 2.5, y: 5.5 }),
  h('path', { d: 'M4 5.5V4a2 2 0 0 1 4 0v1.5' })
])

/**
 * The address bar, naming the page the reader is on by its host and its path
 * behind a padlock.
 */
const address = ({ host, pathname }: Located): VNode => h('div', { class: 'tm-browser-address' }, [
  lock('tm-browser-lock'),
  h('span', { class: 'tm-browser-host' }, host),
  h('span', { class: 'tm-browser-route' }, pathname)
])

/**
 * The tab strip, with the window's three lights, one tab carrying `icon` and
 * named for the site, and the button that would open another.
 */
const strip = (icon: VNode[]): VNode => h('div', { class: 'tm-browser-strip' }, [
  h('span', { class: 'tm-browser-lights' }, [h('i'), h('i'), h('i')]),
  h('div', { class: 'tm-browser-tab' }, [
    ...icon,
    h('span', {}, SITE_TITLE),
    h('span', { class: 'tm-browser-close' }, '×')
  ]),
  h('span', { class: 'tm-browser-plus' }, '+')
])

/**
 * The toolbar, with its glyphs and the address bar.
 */
const toolbar = (located: Located): VNode => h('div', { class: 'tm-browser-toolbar' }, [
  h('span', { class: 'tm-browser-glyphs' }, GLYPHS.map(d =>
    h('svg', { 'aria-hidden': 'true', viewBox: '0 0 16 16' }, [h('path', { d })]))),
  address(located)
])

/**
 * A browser window open on the site, whose tab, favorites, navigation bar, and
 * page each carry the mark a widget hands it through the `icon`, `touch`,
 * `logo`, and `title` slots, the site's name beside the favorite, its sections
 * beside the logo, and the tagline beneath the title, under an address bar
 * naming the page the reader is on. The address stays empty until the page is
 * mounted, so the page the server renders and the one the browser hydrates
 * agree.
 */
export const BrowserWindow = defineComponent({
  name  : 'BrowserWindow',
  slots : Object as SlotsType<{
    icon  : () => VNode[]
    logo  : () => VNode[]
    title : () => VNode[]
    touch : () => VNode[]
  }>,

  setup(_, { slots }) {
    const location = useBrowserLocation()
    const mounted  = useMounted()
    const located  = computed((): Located => mounted.value ? location.value : {})
    return () => h('div', { class: 'tm-browser' }, [
      strip(slots.icon()),
      toolbar(located.value),
      h('div', { class: 'tm-browser-favorites' }, [...slots.touch(), h('span', {}, SITE_TITLE)]),
      h('div', { class: 'tm-browser-nav' }, [
        ...slots.logo(),
        h('span', {}, SECTIONS.map(section => section.label).join(' · '))
      ]),
      h('div', { class: 'tm-browser-hero' }, [...slots.title(), h('span', {}, TAGLINE)])
    ])
  }
})
