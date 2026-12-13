import { fixed, flag } from '@tidemark/kit/drawing'
import { tv }          from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent } from 'vue'

import { SIDED, sideOf }  from '../../lib/shared/data/clone.ts'
import { PUBLISHERS }     from '../../lib/shared/data/holdings.ts'
import type { Unpacking } from '../../lib/shared/data/unpack.ts'
import { hued }           from '../../lib/shared/identity/palette.ts'

/**
 * The pieces of the strip: a head naming what unpacks and how many tars have,
 * with a press that unpacks them again, over the tars grouped by the service
 * each is built from, each group in its side's hue. A run of cycle tars
 * carries its count and a fill along its foot as its cycles unpack.
 */
const STRIP = tv({
  slots: {
    arrow : 'size-13 fill-none stroke-current stroke-1.5',
    chips : 'flex flex-wrap items-center gap-4',
    count : 'font-numerals tabular-nums',
    from  : '@container grid gap-8',
    group : 'grid items-baseline gap-4 @min-460:grid-cols-ledger @min-460:gap-x-8',
    head  : 'flex flex-wrap items-center justify-between gap-x-12 gap-y-6',
    label : 'font-text text-13 text-hue-text',
    name  : 'caps text-ink',
    named : 'flex flex-wrap items-baseline gap-x-10 gap-y-2',
    note  : 'font-numerals text-12 text-quiet tabular-nums',
    ruled : 'border-b-3 border-toronto-shown pb-10',
    run   : 'pointer-events-none absolute inset-x-0 bottom-0 h-2 origin-left bg-hue',
    tars  : 'grid gap-8',

    again: [
      'group inline-flex min-h-28 cursor-pointer items-center gap-6 rounded-pill bg-page px-10 caps text-12',
      'text-link inset-ring-1 inset-ring-rule hover:inset-ring-link focus-visible:outline-2',
      'focus-visible:outline-offset-2 focus-visible:outline-link motion-safe:transition',
      'motion-safe:duration-hover'
    ],

    tar: [
      'relative inline-flex items-center gap-6 overflow-hidden rounded-4 border px-6 py-2 caps text-12',
      'motion-safe:transition-colors motion-safe:duration-fill motion-safe:ease-glide'
    ]
  },

  variants: {
    pressable: {
      false : {},
      true  : {
        tar: [
          'cursor-pointer hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2',
          'focus-visible:outline-link motion-safe:transition-all'
        ]
      }
    },

    unpacked: {
      false : { tar: 'edge-quiet/40 text-quiet' },
      part  : { tar: 'border-hue text-ink' },
      true  : { tar: 'border-transparent ground-hue/16 text-ink' }
    }
  }
})

/**
 * The groups the strip sets the tars in: one for each service, named as the
 * clone's figure names it and in its side's hue, then the tars no service
 * builds, in the strip's own toronto.
 */
const GROUPS = [
  ...PUBLISHERS.map(publisher => ({
    from  : publisher.key as string | null,
    name  : publisher.key,
    sided : SIDED[sideOf(publisher.key)]!
  })),
  { from: null, name: 'Off the shelf', sided: { 'data-side': 'none', 'style': hued('toronto') } }
]

/**
 * The mark of the press that unpacks the tars again, an arrow coming round.
 */
const around = (): VNode => (
  <svg
    aria-hidden='true'
    class={STRIP().arrow()}
    stroke-linecap='round'
    stroke-linejoin='round'
    viewBox='0 0 14 14'
  >
    <path d='M11.5 7a4.5 4.5 0 1 1-1.3-3.2' />
    <path d='M11 1.8v2.6H8.4' />
  </svg>
)

/**
 * One tar of `unpacking`, or one run of cycle tars with its count and a fill
 * along its foot, lit once it has unpacked by `beat`, and a press that
 * unpacks it where `pick` is given.
 */
function tar(
  unpacking : Unpacking,
  beat      : number,
  index     : number,
  pick      : ((index: number) => void) | null
): VNode {
  const one  = unpacking.tars[index]!
  const done = unpacking.done(index, beat)
  const look = STRIP({ pressable: pick !== null, unpacked: done >= 1 ? true : done > 0 ? 'part' : false })
  const body = [
    one.name,
    one.tars > 1 ? <span class={look.count()}>{`× ${one.tars}`}</span> : null,
    one.tars > 1 && done > 0 && done < 1
      ? <span aria-hidden='true' class={look.run()} style={{ transform: `scaleX(${fixed(done, 3)})` }} />
      : null
  ]
  return pick
    ? (
        <button
          class={look.tar()}
          data-done={flag(done >= 1)}
          onClick={() => { pick(index) }}
          title={one.asset}
          type='button'
        >
          {body}
        </button>
      )
    : <span class={look.tar()} data-done={flag(done >= 1)} title={one.asset}>{body}</span>
}

/**
 * The tars of `unpacking` under a head naming them `name`, grouped by the
 * service each is built from, those unpacked by `beat` lit and a run of
 * cycle tars filling along its foot. Each tar is a press where `pick` is
 * given, `again` adds the press that unpacks them all again, and `ruled` draws
 * the release's rule under the strip.
 */
export const Strip = defineComponent({
  name: 'UnpackStrip',

  props: {
    again     : { default: null, type: Function as PropType<(() => void) | null> },
    beat      : { required: true, type: Number },
    name      : { required: true, type: [String, Object] as PropType<string | VNode> },
    pick      : { default: null, type: Function as PropType<((index: number) => void) | null> },
    ruled     : { default: true, type: Boolean },
    unpacking : { required: true, type: Object as PropType<Unpacking> }
  },

  setup(props) {
    return (): VNode => {
      const parts = STRIP()
      const { tars } = props.unpacking
      return (
        <span class={[parts.from(), props.ruled ? parts.ruled() : '']}>
          <span class={parts.head()}>
            <span class={parts.named()}>
              <span class={parts.name()}>{props.name}</span>
              <span class={parts.note()}>
                {`${props.unpacking.unpacked(props.beat)} of ${props.unpacking.count} tars unpacked`}
              </span>
            </span>
            {props.again
              ? (
                  <button class={parts.again()} onClick={props.again} type='button'>
                    {around()}Unpack again
                  </button>
                )
              : null}
          </span>
          <span class={parts.tars()}>
            {GROUPS.filter(group => tars.some(one => one.from === group.from)).map(group => (
              <span class={parts.group()} {...group.sided}>
                <span class={parts.label()}>{group.name}</span>
                <span class={parts.chips()}>
                  {tars.flatMap((one, index) =>
                    one.from === group.from ? [tar(props.unpacking, props.beat, index, props.pick)] : [])}
                </span>
              </span>
            ))}
          </span>
        </span>
      )
    }
  }
})
