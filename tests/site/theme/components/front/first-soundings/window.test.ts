// @vitest-environment happy-dom
import { afterAll, describe, expect, vi } from 'vitest'

const site = vi.hoisted((): Site => ({ frontmatter: {}, sidebar: {} }))

/**
 * VitePress resolves this against the site's own base only inside a build, and
 * hands a component the page's data only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({
    frontmatter : { value: site.frontmatter },
    theme       : { value: { sidebar: site.sidebar } }
  }),
  withBase : (path: string) => `/under${path}`
}))

/**
 * Each section's feature, stood in by a button holding the section's slug.
 */
vi.mock('../../../../../../docs/.vitepress/theme/components/front/first-soundings/live.tsx', () =>
  import('../../../../common/front/live.ts'))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.doUnmock('../../../../../../docs/.vitepress/theme/components/front/first-soundings/live.tsx')
})

import { FRONT_KEY, type Front } from '../../../../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { SOUNDINGS }             from '../../../../../../docs/.vitepress/lib/shared/front/plate/schemas.ts'
import { sounding }              from '../../../../../../docs/.vitepress/theme/components/front/first-soundings/rising.ts'
import { type Site, built }      from '../../../../common/front/front.ts'
import { test }                  from '../../../../common/harness/mounting.ts'
import { staffed }               from '../../../../common/front/staff.ts'

Object.assign(site, built())

const plates = (site.frontmatter[FRONT_KEY] as Front).plates

/**
 * The section the window shows, by the slug of the feature standing shown.
 */
const showing = (staff: ReturnType<typeof staffed>['staff']): string[] =>
  staff.findAll('.feature[data-shown="true"]').map(feature => feature.text())

describe('the frames standing on the sheer surface', () => {
  test('stands the browser, each address, and the window on the surface beneath them, laying none of their own', () => {
    const browser = staffed().staff.get(sounding('browser'))
    const frames  = browser.findAll('.on-sheer')
    const panes   = [...browser.element.children].filter(child => child.classList.contains('on-sheer'))
    expect([browser.classes('on-sheer'), browser.findAll('p.on-sheer').length, panes.length])
      .toStrictEqual([true, SOUNDINGS.length, 1])
    expect(frames).toHaveLength(SOUNDINGS.length + 1)
    expect([browser, ...frames].flatMap(frame => frame.classes()).filter(name => /^(?:bg-|wash-|elevated-|tm-bubble$)/u.test(name)))
      .toStrictEqual([])
  })
})

describe('the window beside the staff', () => {
  test('stands the window under the staff wherever the widget stands narrower than 832 pixels, on the glass as on the front page', () => {
    const { staff } = staffed()
    expect([staff.classes('@container'), staff.classes('*:@max-832:col-span-full')]).toStrictEqual([true, true])
  })

  test('mounts every section’s feature at once, showing the first section’s alone', () => {
    const { staff } = staffed()
    expect(staff.findAll('.feature').map(feature => feature.text()))
      .toStrictEqual(SOUNDINGS.map(section => section.slug))
    expect(showing(staff)).toStrictEqual(['background'])
  })

  test.for(SOUNDINGS.map((section, index) => ({ index, section })))(
    'opens on $section.label’s first page, its minutes stamped, and its other pages bookmarked',
    async ({ index, section }) => {
      const { staff } = staffed()
      await staff.findAll(sounding('rung'))[index]!.trigger('focus')
      const { opener, others } = plates[section.slug]
      const field              = staff.findAll(`${sounding('field')} .tm-stack-now`)
      const marks              = staff.findAll(`${sounding('marks')} .tm-stack-now a`)
      expect(field.map(one => one.text())).toStrictEqual([`tidemark.fyi${opener.link}${opener.minutes} min`])
      expect(marks.map(mark => mark.attributes('href'))).toStrictEqual(others.map(page => `/under${page.link}`))
      expect(showing(staff)).toStrictEqual([section.slug])
    }
  )

  test('names a section with one page in place of its bookmarks', ({ onTestFinished }) => {
    const { others } = plates.background
    plates.background.others = []
    onTestFinished(() => { plates.background.others = others })
    const { staff } = staffed()
    expect(staff.get(`${sounding('marks')} .tm-stack-now`).text()).toBe('Background has one page')
  })

  test('names the window for its section and describes it by what the section holds', () => {
    const { staff } = staffed()
    const panel     = staff.get('[role="region"]')
    expect(panel.attributes('aria-label')).toBe('Background')
    expect(staff.get(`#${panel.attributes('aria-describedby')!}`).text()).toBe(SOUNDINGS[0]!.today)
  })
})

/**
 * What the window's page card says over the page's title, and the title, the
 * address, and the words its link shows, opens, and is read out by.
 */
function carded(
  staff : ReturnType<typeof staffed>['staff']
): { says: string, title: string, href?: string, label?: string } {
  const page = staff.get(sounding('page'))
  return {
    href  : page.attributes('href'),
    label : page.attributes('aria-label'),
    says  : staff.get(`${sounding('says')} .tm-stack-now`).text(),
    title : page.text()
  }
}

describe('the window’s page card', () => {
  test('links the first page by its title from the first paint, saying what to do in the window', () => {
    const { link, title } = plates.background.opener
    expect(carded(staffed().staff))
      .toStrictEqual({ href: `/under${link}`, label: `Open ${title}`, says: 'Point in background', title })
  })

  test('says what the page opens on once a reader holds something, and opens it there', async () => {
    const { staff }       = staffed()
    const { link, title } = plates.background.opener
    await staff.get('.feature[data-shown="true"]').trigger('click')
    expect(carded(staff)).toStrictEqual({
      href  : `/under${link}#held`,
      label : `Open ${title} with background held`,
      says  : 'Opens with background held',
      title : title
    })
  })

  test('trades the hint for what is held in one stack, read out as it changes', () => {
    const says = staffed().staff.get(sounding('says'))
    expect([says.attributes('aria-live'), says.findAll('.tm-stack-layer').map(layer => layer.classes('tm-stack-now'))])
      .toStrictEqual(['polite', [true, false]])
  })

  test('keeps what a reader held in each section apart, showing the hint for one that holds nothing', async () => {
    const { staff } = staffed()
    await staff.get('.feature[data-shown="true"]').trigger('click')
    await staff.findAll(sounding('rung'))[1]!.trigger('focus')
    const { link, title } = plates.data.opener
    expect(carded(staff))
      .toStrictEqual({ href: `/under${link}`, label: `Open ${title}`, says: 'Point in data', title })
  })

  test('gives a reader on a touch device the hint for pressing', () => {
    expect(carded(staffed({ touches: true }).staff).says).toBe('Press in background')
  })
})
