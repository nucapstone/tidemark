import { describe, expect, it } from 'vitest'

import * as parts from '../../../lib/shared/offset/parts.ts'
import { MARKED } from '../../../lib/shared/offset/schemas.ts'

describe('the words of the NAVD 88 Offset’s drawing', () => {
  it('leads with how far the low-water line stands below NAVD 88', () => {
    expect(parts.LEAD).toContain(`low-water line ${Math.abs(MARKED.offset.meters).toFixed(3)} m below`)
  })

  it('reads out each part in a sentence of its own', () => {
    expect(new Set(parts.PARTS.map(part => part.says)).size).toBe(parts.PARTS.length)
  })

  it('names both datums first, then the mark, the offset, VDatum, and the reading', () => {
    expect(parts.PARTS.map(part => part.key))
      .toStrictEqual(['navd', 'tidal', 'mark', 'offset', 'vdatum', 'reading'])
  })

  it('plays the drawing again on a press of the reading, one of its own parts', () => {
    expect(parts.PARTS.map(part => part.key)).toContain(parts.REPLAY.key)
  })

  it('sets VDatum’s offset beside how far it stands from the mark’s', () => {
    expect(parts.PARTS.find(part => part.key === 'vdatum')!.says)
      .toContain(`${Math.abs(MARKED.less!).toFixed(3)} m from where the mark`)
  })
})
