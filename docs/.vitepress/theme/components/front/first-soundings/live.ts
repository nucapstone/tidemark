import { type VNode, defineAsyncComponent, h } from 'vue'

import type { SectionPage, SoundedSlug } from '../../../../lib/shared/front/plate/schemas.ts'
import type { WayName }                  from '../../../../lib/shared/network/water.ts'
import type * as compact                 from '../../catalog/compact.ts'
import * as loaded                       from '../../openings/loaded.ts'

/**
 * Where a reader's use of a section's feature leads, as the address it opens
 * and the words saying what that page opens on, which the window's page card
 * shows once a reader holds something.
 */
export interface Held {
  holding : string
  href    : string
}

/**
 * One section's feature as the window shows it, meaning what the page card
 * says until a reader holds something, on a device that points and on one
 * that only touches, and the feature itself, drawn whether or not its section
 * is `shown`, which calls `hold` with where it leads once a reader holds
 * something in it.
 */
interface Live {
  hint : Readonly<Record<'point' | 'touch', string>>
  view : (opener: SectionPage, shown: boolean, hold: (held: Held) => void) => VNode
}

/**
 * The Station Catalog's card at its compact size, loaded apart from the page,
 * since it draws the coast and reads every column the catalog writes.
 */
const CompactCatalog = defineAsyncComponent(async () =>
  (await import('../../catalog/compact.ts')).CompactCatalog)
/**
 * The heading of The Unsurveyed Gauge each way is set out under, by its
 * anchor, which the link opens the page at.
 */
const WAYS_AT: Readonly<Record<WayName, { anchor: string, heading: string }>> = {
  crew : { anchor: 'distance-and-survey', heading: 'Distance and Survey' },
  pass : { anchor: 'the-height-from-orbit', heading: 'The Height From Orbit' }
}

/**
 * A feature drawn with one plain line beneath it saying what its marks are.
 */
const captioned = (cls: string, feature: VNode, caption: string): VNode =>
  h('div', { class: ['tm-soundings-live', cls] }, [
    feature,
    h('p', { class: 'tm-soundings-caption' }, caption)
  ])

/**
 * Where a reader's use of a feature leads, the page a section opens on at
 * `at`, an anchor or an address's query, beside the words `holding` saying
 * what that page opens on.
 */
const leading = (opener: SectionPage, at: string, holding: string): Held =>
  ({ holding, href: `${opener.link}${at}` })

/**
 * Each section First Soundings stands on its staff, as its window shows it.
 */
export const LIVE: Readonly<Record<SoundedSlug, Live>> = {
  background: {
    hint : {
      point : 'Choose a crew or a pass, and drag the water by its grip',
      touch : 'Choose a crew or a pass, and drag the water'
    },
    view : (opener, shown, hold) => h('div', { class: 'tm-soundings-live tm-soundings-ways' }, [
      h(loaded.EstablishZ, {
        windowed : true,
        onUsed   : (way: WayName) => {
          const { anchor, heading } = WAYS_AT[way]
          hold(leading(opener, `#${anchor}`, `at ${heading}`))
        },
        shown
      })
    ])
  },
  data: {
    hint : {
      point : 'Point at a gauge to read it, and press it to hold it',
      touch : 'Press a gauge to read it and hold it'
    },
    view : (opener, _, hold) => captioned('tm-soundings-catalog', h(CompactCatalog, {
      onHeld: ({ gauge, place }: compact.HeldGauge) => {
        hold(leading(opener, `?gauge=${gauge}#the-station-table`, `with ${place} held`))
      }
    }), 'Each dot is a tide gauge, in the hue of what the column holds there.')
  },
  methods: {
    hint : {
      point : 'Point at a step to light it, and press it to type it',
      touch : 'Press a step to light it and type it'
    },
    view : (opener, _, hold) => captioned('tm-soundings-graph', h(loaded.AnalysisGraph, {
      cards     : false,
      onPressed : (step: string) => {
        hold(leading(opener, `?step=${step}#declaring-a-step`, `with ${step} held`))
      }
    }), 'Each box is a step, and each line carries a result to a step reading it.')
  },
  reproduce: {
    hint : {
      point : 'Press ↻ in the title bar to play the install again',
      touch : 'Tap ↻ in the title bar to play the install again'
    },
    view : (opener, shown, hold) => h(loaded.InstallTerminal, {
      from     : 0,
      onUsed   : () => { hold(leading(opener, '#clone-and-install', 'at Clone and Install')) },
      shown,
      windowed : true
    })
  }
}
