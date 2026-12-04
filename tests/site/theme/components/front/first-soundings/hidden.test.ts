// @vitest-environment happy-dom
import { afterAll, describe, expect, vi } from 'vitest'
import { nextTick }                       from 'vue'

const site = vi.hoisted((): Site => ({ frontmatter: {}, sidebar: {} }))

vi.hoisted(() => vi.resetModules())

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

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
  vi.doUnmock('../../../../../../docs/.vitepress/theme/components/front/first-soundings/live.tsx')
  vi.resetModules()
})

import { sounding }          from '../../../../../../docs/.vitepress/theme/components/front/first-soundings/rising.ts'
import { type Site, built }  from '../../../../common/front/front.ts'
import { resizing, test }    from '../../../../common/harness/mounting.ts'
import * as staffing         from '../../../../common/front/staff.ts'

Object.assign(site, built())

const { staffed } = staffing

/**
 * Every path the staff draws, once the page has answered.
 */
async function drawn(staff: ReturnType<typeof staffed>['staff']): Promise<string[]> {
  await nextTick()
  return staff.findAll(`${sounding('staff')} path`).flatMap(path => path.attributes('d') ?? [])
}

describe('a staff in a frame the page hides', () => {
  test('draws nothing while the staff measures nothing, and draws the water once the page shows it', async () => {
    const resize          = resizing()
    const { staff, tick } = staffed({ laid: false })
    staffing.running(tick, 0, 2)
    expect(await drawn(staff)).toStrictEqual([])
    staffing.laying()
    await resize(staffing.WIDE)
    staffing.running(tick, 2, 2)
    expect((await drawn(staff)).filter(d => d.includes('NaN'))).toStrictEqual([])
    expect(staff.findAll(`${sounding('water')} path`).map(path => path.attributes('d')?.startsWith('M')))
      .toStrictEqual([true, true, true])
  })

  test('keeps the layout it last had once the page hides a staff it laid out, and draws no NaN', async () => {
    const resize          = resizing()
    const { staff, tick } = staffed()
    staffing.running(tick, 0, 2)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0)
    await resize(0)
    staffing.running(tick, 2, 2)
    expect((await drawn(staff)).filter(d => d.includes('NaN'))).toStrictEqual([])
    expect(staff.get(sounding('water')).attributes('width')).toBe(String(staffing.WIDE))
  })
})
