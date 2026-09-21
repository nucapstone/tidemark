import { expect, it } from 'vitest'

import { sectionRoute } from '../../lib/shared/routes.ts'

it('closes a section route on a slash, which VitePress keys a sidebar by', () => {
  expect(sectionRoute('sources')).toBe('/sources/')
})
