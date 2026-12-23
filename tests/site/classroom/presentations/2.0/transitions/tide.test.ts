// @vitest-environment happy-dom
import { expect } from 'vitest'

import { interrupted } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

test('lets one join of slide 9’s veil fall between the style reads of the staff', () => {
  expect(interrupted(9)).toStrictEqual([1, true])
})
