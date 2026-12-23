// @vitest-environment happy-dom
import { expect } from 'vitest'

import { interrupted } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

test('builds the staff off the page, so no join of slide 9’s veil falls between its style reads', () => {
  expect(interrupted(9)).toStrictEqual([0, true])
})
