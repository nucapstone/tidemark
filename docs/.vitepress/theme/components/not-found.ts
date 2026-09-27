import { withBase }      from 'vitepress'
import { type VNode, h } from 'vue'

import { SECTIONS }     from '../../lib/shared/registries.ts'
import { sectionRoute } from '../../lib/shared/routes.ts'

/**
 * The page a reader meets at an address the site carries no page for, which
 * leads back to the front page and to every section in reading order, each
 * beside the one kind of question it answers.
 */
export const notFound = (): VNode => h('div', { class: 'tm-not-found vp-doc' }, [
  h('h1', {}, 'Page Not Found'),
  h('p', {}, 'This site has no page at the address you reached. If you typed it, check that it is spelled '
           + 'correctly, and if you pasted it, check that you copied all of it.'),
  h('p', {}, [
    'Start again from ',
    h('a', { href: withBase('/') }, 'the front page'),
    ' or from one of the sections below, which hold every other page on the site and are '
  + 'listed in reading order:'
  ]),
  h('ol', {}, SECTIONS.map(({ asks, label, slug }) => h('li', {}, [
    h('a', { href: withBase(sectionRoute(slug)) }, label),
    h('span', { class: 'tm-not-found-asks' }, asks)
  ])))
])
