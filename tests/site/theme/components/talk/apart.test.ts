// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** The modules a load of the talk has asked for, in turn. */
const asked = vi.hoisted((): string[] => [])

beforeEach(() => {
  asked.length = 0
  vi.resetModules()
  // Registering each mock again runs its factory on the case's own first import.
  vi.doMock('../../../../../docs/classroom/presentations/2.0/slides/opening.ts', () => {
    asked.push('slide 1')
    return { OPENING: {} }
  })
  vi.doMock('../../../../../docs/.vitepress/theme/components/talk/talk.tsx', () => {
    asked.push('player')
    return { RecordedTalk: () => null }
  })
})

describe('the recorded talk, loaded apart', () => {
  it.each([
    { hash: '', link: 'no moment', wanted: ['slide 1', 'player'] },
    { hash: '#t=38.8', link: 'a moment', wanted: ['player'] }
  ])('asks for $wanted on a link naming $link', async ({ hash, wanted }) => {
    location.hash = hash
    const { TalkApart } = await import('../../../../../docs/.vitepress/theme/components/talk/apart.ts')
    mount(TalkApart)
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(asked).toStrictEqual(wanted)
  })
})
