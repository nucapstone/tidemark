import fs   from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { pagesDir } from '../../lib/shared/paths.ts'
import { SECTIONS } from '../../lib/shared/registries.ts'

const holdsAnOverview = (directory: string, entry: fs.Dirent): boolean =>
  entry.isDirectory() && fs.existsSync(path.join(directory, entry.name, 'index.md'))

it('registers every directory of pages, so none sits outside the navigation', () => {
  const pages    = pagesDir(import.meta.url)
  const sections = fs.readdirSync(pages, { withFileTypes: true })
    .filter(entry => holdsAnOverview(pages, entry))
    .map(entry => entry.name)
  expect(SECTIONS.map(({ slug }) => slug).toSorted()).toStrictEqual(sections.toSorted())
})
