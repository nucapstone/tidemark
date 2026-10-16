// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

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
vi.mock('../../../../../theme/components/front/first-soundings/live.ts', () => import('../../../../common/live.ts'))

import { FRONT_KEY, type Front } from '../../../../../lib/shared/site/content-schemas.ts'
import { SOUNDINGS }             from '../../../../../lib/shared/front/plate/schemas.ts'
import { type Site, built }      from '../../../../common/front.ts'
import { test }                  from '../../../../common/mounting.ts'
import { staffed }               from '../../../../common/staff.ts'

Object.assign(site, built())

const plates = (site.frontmatter[FRONT_KEY] as Front).plates

/**
 * The section the window shows, by the slug of the feature standing shown.
 */
const showing = (staff: ReturnType<typeof staffed>['staff']): string[] =>
  staff.findAll('.feature[data-shown="true"]').map(feature => feature.text())

describe('the window beside the staff', () => {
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
      await staff.findAll('.tm-soundings-rung')[index]!.trigger('focus')
      const { opener, others } = plates[section.slug]
      const field              = staff.findAll('.tm-soundings-field .tm-stack-now')
      const marks              = staff.findAll('.tm-soundings-marks .tm-stack-now a')
      expect(field.map(one => one.text())).toStrictEqual([`tidemark.fyi${opener.link}${opener.minutes} min`])
      expect(marks.map(mark => mark.attributes('href'))).toStrictEqual(others.map(page => `/under${page.link}`))
      expect(showing(staff)).toStrictEqual([section.slug])
    }
  )

  test('names a section with one page in place of its bookmarks', () => {
    const { staff } = staffed()
    expect(staff.get('.tm-soundings-marks .tm-stack-now').text()).toBe('Background has one page')
  })

  test('names the window for its section and describes it by what the section holds', () => {
    const { staff } = staffed()
    const panel     = staff.get('.tm-soundings-panel')
    expect(panel.attributes('aria-label')).toBe('Background')
    expect(staff.get(`#${panel.attributes('aria-describedby')!}`).text()).toBe(SOUNDINGS[0]!.today)
  })
})

describe('the window’s status bar', () => {
  test('says what to do in the window until a reader holds something, then links where it leads', async () => {
    const { staff } = staffed()
    const said      = () => staff.get('.tm-soundings-status').text()
    const hint      = said()
    await staff.get('.feature[data-shown="true"]').trigger('click')
    expect([hint, said()]).toStrictEqual(['Point in background', 'Open background'])
    expect(staff.get('.tm-soundings-go').attributes('href')).toBe(`/under${plates.background.opener.link}#held`)
    expect(staff.get('.tm-soundings-status').attributes('aria-live')).toBe('polite')
  })

  test('keeps what a reader held in each section apart, showing the hint for one that holds nothing', async () => {
    const { staff } = staffed()
    await staff.get('.feature[data-shown="true"]').trigger('click')
    await staff.findAll('.tm-soundings-rung')[1]!.trigger('focus')
    expect(staff.get('.tm-soundings-status').text()).toBe('Point in data')
  })

  test('gives a reader on a touch device the hint for pressing', () => {
    expect(staffed(true).staff.get('.tm-soundings-status').text()).toBe('Press in background')
  })
})
