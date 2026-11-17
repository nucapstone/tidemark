import { tv }                                           from 'tailwind-variants/lite'
import { type Component, type PropType, type VNode, defineComponent, h } from 'vue'

import { FETCHED, RUNS } from '../../../lib/shared/data/clone.ts'
import { useCount }      from '../../../lib/shared/reproduce/counting.ts'
import { Who }           from './parts.tsx'
import { Shrunk }        from './previews.tsx'

/**
 * The milliseconds between one tar unpacking and the next, and then between
 * one place filling and the next.
 */
const BEAT = 360
/**
 * The command each place a fetch fills runs, set as a plain block, which the
 * cards beneath the shelf read.
 */
const BLOCKS: Readonly<Record<string, string>> = Object.fromEntries(RUNS.entries().map(([key, runs]) =>
  [key, `<div class="language-bash"><pre><code>${runs.join('\n')}</code></pre></div>`]))
/**
 * The pieces of the replay's seed: the release's name over its tars, each
 * lighting once unpacked, over the clone they fill.
 */
const SEED = tv({
  slots: {
    from  : 'grid gap-6 border-b-3 border-toronto-shown pb-8',
    name  : 'flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2',
    note  : 'font-numerals text-12 text-quiet tabular-nums',
    seed  : 'grid gap-10',
    tar   : 'rounded-4 border px-6 py-2 caps motion-safe:transition-colors '
          + 'motion-safe:duration-fill motion-safe:ease-glide',
    tars  : 'flex flex-wrap gap-4'
  },

  variants: {
    unpacked: {
      false : { tar: 'edge-quiet/40 text-quiet' },
      true  : { tar: 'border-transparent ground-toronto-shown/16 text-ink' }
    }
  }
})
/**
 * The stamp each tile of the seeded clone takes: its data unpacked from the
 * release, or shipped with the clone.
 */
const STAMPED = { false: 'Unpacked', true: 'Shipped' } as const
/**
 * The tars a release carries, as the Data overview's The Release names them.
 */
const TARS: readonly string[] = [
  'service answers', 'coastline', 'NOAA stations', 'ERDDAP gauges', 'USGS gauges', 'GEOID18', 'NGL',
  'SWOT Level 2', 'SWOT Level 3'
]

/**
 * The replay's seed: release `tag`'s tars unpacking one after another under
 * its name, over the Data overview's fresh clone drawn live from `shelf`,
 * every place a fetch fills coming to hold its data in turn once the tars have
 * unpacked, its instruments and their wires set aside, since nothing is
 * fetched.
 */
export const Seeded = defineComponent({
  name: 'ReproduceSeeded',

  props: {
    shelf : { required: true, type: Object as PropType<Component> },
    tag   : { required: true, type: String }
  },

  setup(props) {
    const turn = useCount(TARS.length + FETCHED.length, BEAT)
    return (): VNode => {
      const parts    = SEED()
      const unpacked = Math.min(turn.value, TARS.length)
      const fetched  = FETCHED.slice(0, turn.value - unpacked).map(holding => holding.key)
      return (
        <span class={parts.seed()}>
          <span class={parts.from()}>
            <span class={parts.name()}>
              <span class='caps'><Who side='release'>{`Release ${props.tag}`}</Who></span>
              <span class={parts.note()}>{`${unpacked} of ${TARS.length} tars unpacked`}</span>
            </span>
            <span class={parts.tars()}>
              {TARS.map((tar, at) => <span class={SEED({ unpacked: at < unpacked }).tar()}>{tar}</span>)}
            </span>
          </span>
          <Shrunk class='seed-shelf' tall={0.36}>
            {h(props.shelf, { blocks: BLOCKS, fetched, stamped: STAMPED }, { default: () => [] })}
          </Shrunk>
        </span>
      )
    }
  }
})
