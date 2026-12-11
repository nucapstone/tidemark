// @vitest-environment happy-dom
import { type VueWrapper, mount }          from '@vue/test-utils'
import { afterAll, describe, expect, vi } from 'vitest'
import { h }                               from 'vue'
import { renderToString }                  from 'vue/server-renderer'

const site = vi.hoisted(() => ({ frontmatter: {} as Record<string, unknown> }))

/**
 * VitePress hands a component the page's data only inside a running site, and
 * resolves an address against the site's own base only inside a build.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({ frontmatter: { value: site.frontmatter } }),
  withBase : (path: string) => `/under${path}`
}))

// A worker shares its modules across files, so each mock goes once the file ends.
afterAll(() => {
  vi.doUnmock('vitepress')
})

import { FreshClone }                                from '../../../../../docs/.vitepress/theme/components/data/clone.tsx'
import { overview }                                  from '../../../common/front/front.ts'
import { asking, holding, test }                     from '../../../common/harness/mounting.ts'

Object.assign(site.frontmatter, overview)

/**
 * Whether the strip at the clone's foot shows the presses that unpack the tars
 * again, each tar and the strip's own.
 */
const pressable = (figure: VueWrapper): boolean[] =>
  [figure.findAll('button[title$=".tar.zst"]').length > 0, figure.findAll('button').some(one => one.text() === 'Unpack again')]

describe('the fresh clone while the site’s drawings are paused', () => {
  test.each([
    { by: 'the reader’s switch', pause: () => holding() },
    { by: 'a preference for reduced motion', pause: () => asking('reduce') }
  ])('shows no press while $by pauses the drawings, and each press once they play', async ({ pause }) => {
    const figure = mount(FreshClone, { attachTo: document.body })
    await pause()
    const paused = pressable(figure)
    await holding(false)
    expect([paused, pressable(figure)]).toStrictEqual([[false, false], [true, true]])
  })

  test('renders every press for the server whatever the reader prefers, so the page hydrates as it was rendered', async () => {
    await asking('reduce')
    const rendered = await renderToString(h(FreshClone))
    expect([/<button[^>]*title="[^"]+\.tar\.zst"/u.test(rendered), rendered.includes('Unpack again')]).toStrictEqual([true, true])
  })
})
