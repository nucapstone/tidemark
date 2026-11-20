import { describe, expect, it } from 'vitest'

import { SCHEMES } from '../../../lib/shared/identity/palette.ts'
import { sealRow } from '../../../lib/shared/preview/seals.ts'

describe('the README’s row of seals', () => {
  it.for(SCHEMES)('writes the row under the %s scheme as its file', async scheme => {
    await expect(sealRow(scheme, import.meta.url)).toMatchFileSnapshot(`../../../../assets/seals/${scheme}.svg`)
  })
})
