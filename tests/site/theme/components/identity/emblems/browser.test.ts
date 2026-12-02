// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h, nextTick }            from 'vue'

import { SITE_TITLE, TAGLINE } from '../../../../../../docs/.vitepress/lib/shared/site/constants.ts'
import { SECTIONS }            from '../../../../../../docs/.vitepress/lib/shared/site/registries.ts'
import { BrowserWindow }       from '../../../../../../docs/.vitepress/theme/components/identity/emblems/browser.tsx'
import { browser, test }       from '../../../../common/harness/mounting.ts'

/**
 * A window whose tab, favorites, navigation bar, and page each carry a mark
 * named for the slot it fills.
 */
const drawn = (): VueWrapper => mount(BrowserWindow, {
  props : { label: 'A window' },
  slots : {
    icon  : () => [h('i', { class: 'icon' })],
    logo  : () => [h('i', { class: 'logo' })],
    title : () => [h('i', { class: 'title' })],
    touch : () => [h('i', { class: 'touch' })]
  }
})

describe('a browser window open on the site', () => {
  test.each([
    { mark: 'icon',  on: 'the tab',            says: `${SITE_TITLE}×`                                   },
    { mark: 'touch', on: 'the favorites',      says: SITE_TITLE                                         },
    { mark: 'logo',  on: 'the navigation bar', says: SECTIONS.map(section => section.label).join(' · ') },
    { mark: 'title', on: 'the page',           says: TAGLINE                                            }
  ])('sets the $mark it is handed on $on, beside what the site sets there', ({ mark, says }) => {
    expect(drawn().get(`.${mark}`).element.parentElement!.textContent).toBe(says)
  })

  test('names the page the reader is on in its address bar once the page is mounted', async () => {
    browser().setURL('https://tidemark.fyi/identity/')
    const drawing = drawn()
    const said    = () => [...drawing.get('svg[viewBox="0 0 12 12"]').element.parentElement!.children].slice(1).map(part => part.textContent)
    expect(said()).toStrictEqual(['', ''])
    await nextTick()
    expect(said()).toStrictEqual(['tidemark.fyi', '/identity/'])
  })
})
