import { useBrowserLocation, useMounted }                      from '@vueuse/core'
import { tv }                                                  from 'tailwind-variants/lite'
import { type SlotsType, type VNode, computed, defineComponent } from 'vue'

import { SITE_TITLE, TAGLINE } from '../../../../lib/shared/site/constants.ts'
import { SECTIONS }            from '../../../../lib/shared/site/registries.ts'
import { lights }              from '../../../shared/lights.tsx'

/**
 * The page the reader is on, by its host and its path, each absent until the
 * page is mounted, since the server that renders it knows no address.
 */
interface Located {
  host?     : string
  pathname? : string
}

/**
 * The classes a widget draws the padlock's body and its shackle in, where it
 * draws them itself.
 */
interface Locked {
  body?    : string
  shackle? : string
}

/**
 * The glyphs a browser's toolbar leads with, meaning back, forward, and reload,
 * each drawn on a square 16 across.
 */
const GLYPHS = ['M10 3 5 8l5 5', 'M6 3l5 5-5 5', 'M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5'] as const

/**
 * The parts of a browser window open on the site, its chrome set in the
 * reader's own interface face as a browser sets it: the tab strip, a shade
 * below the page the tab opens onto, with the window's three lights, the tab,
 * and the button that would open another, the toolbar with its glyphs and the
 * address bar, the favorites, and the site's page beneath, its navigation bar
 * and its hero, whose words read quiet beside the marks the window carries.
 */
const PARTS = tv({
  slots: {
    address : 'flex h-28 min-w-0 flex-1 items-center gap-7 overflow-hidden rounded-pill ground-black/5 px-12 font-system text-12.5/1 whitespace-nowrap text-quiet shadow-groove dark:bg-raised',
    base    : 'overflow-hidden rounded-10 border border-rule bg-page',
    close   : 'ml-auto text-13 text-quiet',
    glyphs  : 'flex gap-9 text-quiet *:size-14 *:fill-none *:stroke-current *:stroke-1.6',
    hero    : 'grid justify-items-center gap-8 px-16 pt-26 pb-22',
    host    : 'text-ink',
    light   : 'size-10 rounded-pill',
    lights  : 'flex gap-6 self-center pt-0 pr-6 pb-6 pl-2',
    lock    : 'size-11 flex-none',
    nav     : 'flex items-center gap-10 border-b border-rule px-12 py-8',
    plus    : 'px-4 pb-8 font-system text-16/1 text-quiet',
    route   : 'overflow-hidden text-ellipsis',
    said    : 'text-center text-14/1.55 text-quiet',
    strip   : 'flex items-end gap-8 ground-black/6 px-10 pt-8 dark:bg-sunken',
    toolbar : 'flex items-center gap-12 border-b border-rule bg-page px-10 py-7',

    favorites: 'flex items-center gap-8 border-b border-rule px-12 py-6 font-system text-12/1 text-quiet',

    sections: 'truncate font-numerals text-9.6/normal tracking-0.1 text-quiet uppercase',

    tab: [
      'flex min-w-150 items-center gap-7 rounded-t-8 bg-page pt-7 pr-10 pb-8 pl-12 font-system text-12/1 text-ink',
      'ring ring-rule clip-tab'
    ]
  }
})

/**
 * The padlock a browser's address field opens on, for a page served over
 * HTTPS, its body and its shackle drawn on a square 12 across, which `cls`
 * sizes and inks and `drawn` draws the parts of.
 */
export const lock = (cls: string, drawn: Locked = {}): VNode => (
  <svg aria-hidden='true' class={cls} viewBox='0 0 12 12'>
    <rect class={drawn.body} height={5} rx={1.2} width={7} x={2.5} y={5.5} />
    <path class={drawn.shackle} d='M4 5.5V4a2 2 0 0 1 4 0v1.5' />
  </svg>
)

/**
 * The address bar, naming the page the reader is on by its host and its path
 * behind a padlock.
 */
const address = ({ host, pathname }: Located): VNode => (
  <div class={PARTS().address()}>
    {lock(PARTS().lock(), { body: 'fill-current', shackle: 'fill-none stroke-current stroke-1.3' })}
    <span class={PARTS().host()}>{host}</span>
    <span class={PARTS().route()}>{pathname}</span>
  </div>
)

/**
 * The tab strip, with the window's three lights, one tab carrying `icon` and
 * named for the site, and the button that would open another.
 */
const strip = (icon: VNode[]): VNode => (
  <div class={PARTS().strip()}>
    <span class={PARTS().lights()}>{lights(PARTS().light())}</span>
    <div class={PARTS().tab()}>
      {icon}
      <span>{SITE_TITLE}</span>
      <span class={PARTS().close()}>×</span>
    </div>
    <span class={PARTS().plus()}>+</span>
  </div>
)

/**
 * The toolbar, with its glyphs and the address bar.
 */
const toolbar = (located: Located): VNode => (
  <div class={PARTS().toolbar()}>
    <span class={PARTS().glyphs()}>
      {GLYPHS.map(d => <svg aria-hidden='true' stroke-linecap='round' stroke-linejoin='round' viewBox='0 0 16 16'><path d={d} /></svg>)}
    </span>
    {address(located)}
  </div>
)

/**
 * A browser window open on the site, whose tab, favorites, navigation bar, and
 * page each carry the mark a widget hands it through the `icon`, `touch`,
 * `logo`, and `title` slots, the site's name beside the favorite, its sections
 * beside the logo, and the tagline beneath the title, under an address bar
 * naming the page the reader is on. The address stays empty until the page is
 * mounted, so the page the server renders and the one the browser hydrates
 * agree.
 *
 * Args:
 *   label : The words the window reads as, one picture with its marks inside.
 */
export const BrowserWindow = defineComponent({
  name  : 'BrowserWindow',
  props : { label: { required: true, type: String } },
  slots : Object as SlotsType<{
    icon  : () => VNode[]
    logo  : () => VNode[]
    title : () => VNode[]
    touch : () => VNode[]
  }>,

  setup(props, { slots }) {
    const location = useBrowserLocation()
    const mounted  = useMounted()
    const located  = computed((): Located => mounted.value ? location.value : {})
    return () => {
      const parts = PARTS()
      return (
        <div aria-label={props.label} class={parts.base()} role='img'>
          {strip(slots.icon())}
          {toolbar(located.value)}
          <div class={parts.favorites()}>
            {slots.touch()}
            <span>{SITE_TITLE}</span>
          </div>
          <div class={parts.nav()}>
            {slots.logo()}
            <span class={parts.sections()}>{SECTIONS.map(section => section.label).join(' · ')}</span>
          </div>
          <div class={parts.hero()}>
            {slots.title()}
            <span class={parts.said()}>{TAGLINE}</span>
          </div>
        </div>
      )
    }
  }
})
