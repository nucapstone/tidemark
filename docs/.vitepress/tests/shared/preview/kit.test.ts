import { describe, expect, it } from 'vitest'

import risen            from '../../../lib/rendered/risen.svg?raw'
import * as svg         from '../../../lib/shared/drawing/svg.ts'
import { FACES }        from '../../../lib/shared/identity/faces.ts'
import { EMBLEMS }      from '../../../lib/shared/identity/palette.ts'
import { projectFacts } from '../../../lib/shared/site/manifest.ts'
import { KIT }          from '../../common/preview/preview.ts'

describe('the kit every card is drawn from', () => {
  it('takes the host and the version the manifest declares', () => {
    const { host, version } = projectFacts(import.meta.url)
    expect([KIT.facts.host, KIT.facts.version]).toStrictEqual([host, version])
  })

  it('reads every mark the palette files, under the path it files it by', () => {
    expect(Object.keys(KIT.marks)).toStrictEqual(Object.keys(EMBLEMS))
  })

  it.each(Object.entries(KIT.marks))('reads what %s draws inside its own box', (_, drawn) => {
    expect(drawn.inked).toContain('class="m"')
    expect(drawn.box.slice(2)).toStrictEqual([drawn.across, drawn.down])
  })

  it('reads the drawing docs:render writes of the monogram risen on its horizon', () => {
    expect(KIT.risen).toStrictEqual(svg.drawnIn(risen))
  })

  it('hands satori every face the site sets, by the family the site names it', () => {
    expect(KIT.fonts.map(font => font.name)).toStrictEqual(Object.values(FACES).map(face => face.family))
  })
})
