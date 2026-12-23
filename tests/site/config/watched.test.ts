import { describe, expect, it, vi } from 'vitest'

import { unwatched, watched } from '../../../docs/.vitepress/lib/config/watched.ts'

type Bundle = (this: { error: (message: string) => void }, options: unknown, bundle: object) => void

describe('the :has() selectors that read a pointer or the focus', () => {
  it.each([
    ['.a:has(a:focus-visible){}', [':has(a:focus-visible)']],
    ['.a:has(.b:nth-child(1):is(:hover,:focus-within)) p{}', [':has(.b:nth-child(1):is(:hover,:focus-within))']],
    ['.has-hover\\:x:has(:hover){}', [':has(:hover)']],
    ['.a:has(.b):hover, .c:has(>code):focus-visible{}', []],
    ['.a:has(.hover\\:underline){}', []],
    ['.has-\\[\\:has\\(\\:hover\\)\\]{}', []]
  ])('reads %s', (css, found) => {
    expect(watched(css)).toStrictEqual(found)
  })

  it.each([
    ['assets/style.css', '.a:has(:hover){}', 1],
    ['assets/style.css', '.a:hover{}', 0],
    ['assets/app.js', '.a:has(:hover){}', 0]
  ])('fails the build for %s holding %s %i times', (fileName, source, failures) => {
    const error = vi.fn<(message: string) => void>()
    const bundle = { [fileName]: { fileName, source, type: 'asset' } }
    const check = unwatched().generateBundle as unknown as Bundle
    check.call({ error }, {}, bundle)
    expect(error).toHaveBeenCalledTimes(failures)
  })
})
