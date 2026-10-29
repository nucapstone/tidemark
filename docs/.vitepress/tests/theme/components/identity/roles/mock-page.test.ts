// @vitest-environment happy-dom
import values               from '@tidemark/kit/manifest.json' with { type: 'json' }
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { contoursAt, inkAt } from '../../../../../lib/shared/front/contours/contours.ts'
import { DEPTHS }            from '../../../../../lib/shared/front/contours/schemas.ts'
import * as palette          from '../../../../../lib/shared/identity/palette.ts'
import { mockPage }          from '../../../../../theme/components/identity/roles/mock-page.ts'
import { test }              from '../../../../common/harness/mounting.ts'

describe('the water beneath a role’s page', () => {
  test('draws each line at the stroke weight the site declares for it, as the front page draws it', () => {
    const widths = mount({ render: () => mockPage('page', 'light') }).get('.tm-mock-water').findAll('path')
      .map(line => line.element.style.getPropertyValue('stroke-width'))
    expect(widths).toStrictEqual(contoursAt(0, 0).map((_, index) => palette.declared(`stroke-${inkAt(index).width}`)))
  })

  test('draws the water from stroke weights the site declares', () => {
    expect(values.strokes).toEqual(expect.arrayContaining([DEPTHS.ink.lead.width, DEPTHS.ink.rest.width]))
  })
})
