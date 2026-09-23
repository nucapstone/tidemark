import fs   from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { pagesDir } from '../../lib/shared/paths.ts'
import { SECTIONS } from '../../lib/shared/registries.ts'

it('registers every directory of pages, so none sits outside the navigation', () => {
  const sections = fs.globSync('*/index.md', { cwd: pagesDir(import.meta.url) }).map(file => path.dirname(file))
  expect(SECTIONS.map(({ slug }) => slug).toSorted()).toStrictEqual(sections.toSorted())
})
