// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h, nextTick }            from 'vue'

import { SITE_TITLE, TAGLINE } from '../../../../../lib/shared/site/constants.ts'
import { SECTIONS }            from '../../../../../lib/shared/site/registries.ts'
import { BrowserWindow }       from '../../../../../theme/components/identity/emblems/browser.ts'
import { browser, test }       from '../../../../common/mounting.ts'

/**
 * A window whose tab, favorites, navigation bar, and page each carry a mark
 * named for the slot it fills.
 */
const drawn = (): VueWrapper => mount(BrowserWindow, {
  slots: {
    icon  : () => [h('i', { class: 'icon' })],
    logo  : () => [h('i', { class: 'logo' })],
    title : () => [h('i', { class: 'title' })],
    touch : () => [h('i', { class: 'touch' })]
  }
})

describe('a browser window open on the site', () => {
  test.each([
    { mark: 'icon',  on: '.tm-browser-tab',       says: `${SITE_TITLE}×`                                   },
    { mark: 'touch', on: '.tm-browser-favorites', says: SITE_TITLE                                         },
    { mark: 'logo',  on: '.tm-browser-nav',       says: SECTIONS.map(section => section.label).join(' · ') },
    { mark: 'title', on: '.tm-browser-hero',      says: TAGLINE                                            }
  ])('sets the $mark it is handed on $on, beside what the site sets there', ({ mark, on, says }) => {
    const part = drawn().find(on)
    expect([part.find(`.${mark}`).exists(), part.text()]).toStrictEqual([true, says])
  })

  test('names the page the reader is on in its address bar once the page is mounted', async () => {
    browser().setURL('https://tidemark.fyi/reference/identity')
    const drawing = drawn()
    const said    = () => [drawing.find('.tm-browser-host').text(), drawing.find('.tm-browser-route').text()]
    expect(said()).toStrictEqual(['', ''])
    await nextTick()
    expect(said()).toStrictEqual(['tidemark.fyi', '/reference/identity'])
  })
})
