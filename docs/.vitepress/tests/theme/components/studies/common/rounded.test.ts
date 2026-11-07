// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import { PassAveraging } from '../../../../../theme/components/studies/averaging/averaging.tsx'
import { SoundAir }      from '../../../../../theme/components/studies/gauge/gauge.tsx'
import { WrongHeight }   from '../../../../../theme/components/studies/height/height.tsx'
import { FourSources }   from '../../../../../theme/components/studies/sources/sources.tsx'
import { SwathShape }    from '../../../../../theme/components/studies/swath/swath.tsx'
import { VanDeCasteele } from '../../../../../theme/components/studies/water/water.tsx'
import { WindowSearch }  from '../../../../../theme/components/swot/window/window.tsx'
import { offScaleIn }    from '../../../../common/harness/served.ts'

describe('the widgets of the studies as the server renders them', () => {
  test.each([
    ['the averaging of passes', PassAveraging],
    ['the air over the gauge', SoundAir],
    ['the wrong height', WrongHeight],
    ['the four sources', FourSources],
    ['the shape of the swath', SwathShape],
    ['the van de Casteele sweep', VanDeCasteele],
    ['the window search', WindowSearch]
  ])('hold %s to a fixed count of places and declared opacities', async (_, widget) => {
    expect(await offScaleIn(widget)).toStrictEqual([])
  })
})
