import * as svg                           from '@tidemark/kit/drawing'
import { tv }                             from 'tailwind-variants/lite'
import { type VNode, defineComponent, h } from 'vue'

import monogram from '../../../assets/logo.svg'
import wordmark from '../../../assets/title.svg'

/**
 * The bat, two scalloped wings either side of a body with two ears, drawn about
 * its middle.
 */
const BAT = svg.root([-16, -4, 32, 13], {
  'aria-hidden' : 'true',
  'class'       : 'block w-full',
  'role'        : 'presentation'
}, [
  svg.el('path', {
    d: 'M0 4C-4-2-10-3-15 1C-12 1-11 4-12 6C-9 4-6 5-5 8C-3 6-1 6 0 7C1 6 3 6 5 8C6 5 9 4 12 6C11 4 12 1 15 1'
     + 'C10-3 4-2 0 4Z'
  }),
  svg.el('path', { d: 'M-2 0-1.5-3 0-1 1.5-3 2 0Z' })
])
export const MARKS = { monogram, wordmark }
/**
 * The wordmark's parts, the title as the hero sets it and a small bat in the
 * page's ink above the end of its letters, which shows only through October.
 */
const PARTS = tv({
  slots: {
    bat  : 'pointer-events-none absolute hidden fill-ink october:block',
    base : 'relative mx-auto block w-wordmark',
    mark : 'block w-full'
  }
})()
/**
 * Where the bat stands over the title and how wide it is, each a share of the
 * title's width, measured from `docs/assets/title.svg` above its last letter.
 */
const PERCHED = { left: '92.6%', top: '4%', width: '3.4%' }

/**
 * The title at the head of the front page, under `alt="tidemark"`, with the bat
 * perched above its last letter, which shows while the page's root carries the
 * mark `useOctober` sets through October.
 */
export const Wordmark = defineComponent({
  name: 'Wordmark',

  setup() {
    return (): VNode => h('div', { class: PARTS.base() }, [
      h('img', { alt: 'tidemark', class: PARTS.mark(), src: MARKS.wordmark }),
      h('span', { class: PARTS.bat(), innerHTML: BAT, style: PERCHED })
    ])
  }
})
