import { describe, expect, it } from 'vitest'

import { huedOf }  from '../../../../lib/shared/gauges/map/stations.ts'
import { hued }    from '../../../../lib/shared/identity/palette.ts'

describe('the hue a gauge’s standing tints', () => {
  it.each([
    { color: 'celadon', standing: 'anchor' },
    { color: 'apricot', standing: 'target' }
  ] as const)('tints a gauge standing as an $standing in $color', ({ color, standing }) => {
    expect(huedOf(standing)).toStrictEqual(hued(color))
  })
})
