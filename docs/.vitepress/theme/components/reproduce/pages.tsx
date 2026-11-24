import { tv } from 'tailwind-variants/lite'
import { type Component, type FunctionalComponent, type PropType, type VNode, defineComponent, h } from 'vue'

import { useCount }                    from '../../../lib/shared/reproduce/counting.ts'
import { DATA, type Datum }            from '../../../lib/shared/sandbox/schemas.ts'
import { PORTS, type Side, Who, code } from './parts.tsx'
import { Shrunk }                      from './previews.tsx'

/**
 * The pieces of a preview's page: its heading, its numbered list, each item's
 * tick filling once done, the files beneath a visual, and the pane it sits on.
 */
const PAGE = tv({
  slots: {
    file    : 'flex flex-wrap items-center gap-8',
    files   : 'grid gap-6 pt-4',
    found   : 'size-15 flex-none veil-seacaller-shown/24 stroke-seacaller-shown stroke-1.5',
    heading : 'font-title text-17/1.3 text-ink',
    item    : 'flex items-baseline gap-10 text-14/1.5 text-quiet data-done:text-ink '
            + 'motion-safe:transition-colors motion-safe:duration-travel motion-safe:ease-glide',
    list    : 'grid gap-6',
    name    : 'inline-flex items-center gap-4 rounded-4 bg-cite-wash px-6 py-3 leading-1.25 '
            + 'whitespace-nowrap text-ink',
    page    : 'grid gap-12',
    pane    : 'block rounded-6 bg-raised p-10',
    tick    : 'grid size-24 flex-none place-items-center rounded-pill border-1.5 border-rule font-numerals '
            + 'text-12 text-quiet '
            + 'group-data-done:border-deep group-data-done:bg-deep group-data-done:text-page '
            + 'motion-safe:transition-colors '
            + 'motion-safe:duration-travel motion-safe:ease-glide'
  }
})
/**
 * The two sides of the replay's pair, each with its own name.
 */
const SIDES: readonly { name: (tag: string) => string, side: Side }[] = [
  { name: tag => `Release ${tag}`, side: 'release' },
  { name: () => 'The rebuild', side: 'rebuild' }
]
/**
 * The pieces of the split preview: its frame, each side under its name and port
 * on one line, ruled beneath in that site's color, the port layered over the
 * window's link, and the seam between the sides, across the frame where it is
 * narrow and down it where it is wide.
 */
const SPLIT = tv({
  slots: {
    frame : 'grid grid-cols-1 rounded-6 bg-raised @min-352:grid-cols-2',
    name  : 'flex items-baseline justify-between gap-8 border-b-3 pb-4',
    port  : 'relative font-numerals text-12 text-quiet',
    side  : 'grid min-w-0 content-start gap-6 p-8',
    split : '@container block'
  },

  variants: {
    side: {
      rebuild : {
        name : 'border-celadon-shown',
        side : 'border-t-2 border-quiet @min-352:border-t-0 @min-352:border-l-2'
      },
      release : { name: 'border-toronto-shown' }
    }
  }
})
/**
 * The steps On Windows sets out, as its page lists them.
 */
const WINDOWS: readonly (readonly (string | VNode)[])[] = [
  ['Open PowerShell as an administrator, run ', code('wsl --install'), ', and restart'],
  ['Open Ubuntu from the Start menu and choose a Linux username and password'],
  ['Inside Ubuntu, run the setup line under The Setup Script'],
  ['Run ', code('sudo apt install -y jq'), ', since a fresh Ubuntu does not carry it']
]
/**
 * On Windows as its page draws it, each step marked done in turn as a reader
 * would work down it.
 */
export const OnWindows = defineComponent({
  name: 'ReproduceOnWindows',

  setup() {
    const done  = useCount(WINDOWS.length, 900)
    const parts = PAGE()
    return (): VNode => (
      <span class={parts.page()}>
        <span class={parts.heading()}>On Windows</span>
        <span class={parts.list()}>
          {WINDOWS.map((words, at) => (
            <span class={['group', parts.item()]} data-done={at < done.value ? '' : undefined}>
              <span class={parts.tick()}>{at + 1}</span>
              <span>{words}</span>
            </span>
          ))}
        </span>
      </span>
    )
  }
})
/**
 * One frame split at a seam, each half the offsets figure as one site draws it
 * live under its own port: the release's on the left and the rebuild's on the
 * right, one above the other in a narrow frame.
 */
export const Split = defineComponent({
  name: 'ReproduceSplit',

  props: {
    tag    : { required: true, type: String },
    widget : { required: true, type: Object as PropType<Component> }
  },

  setup: props => (): VNode => {
    const split = SPLIT()
    return (
      <span class={split.split()}>
        <span class={split.frame()}>
          {SIDES.map(({ name, side }) => {
            const parts = SPLIT({ side })
            return (
              <span class={parts.side()}>
                <span class={parts.name()}>
                  <span class='caps'><Who side={side}>{name(props.tag)}</Who></span>
                  <span class={parts.port()} title={PORTS[side]}>{`:${PORTS[side].split(':')[1]}`}</span>
                </span>
                <Shrunk tall={0.62}>{h(props.widget)}</Shrunk>
              </span>
            )
          })}
        </span>
      </span>
    )
  }
})
/**
 * A visual on the Sandbox's glass, drawn from `widget` with `tall` of it
 * shown, over each file `data` names that it reads, each ringed as the replay
 * matched it.
 */
export const Glass: FunctionalComponent<{ data: readonly Datum[], tall: number, widget: Component }> =
  ({ data, tall, widget }) => {
    const parts = PAGE()
    return (
      <span class={parts.page()}>
        <span class={parts.pane()}><Shrunk tall={tall}>{h(widget)}</Shrunk></span>
        <span class={parts.files()}>
          {data.map(datum => (
            <span class={parts.file()}>
              <svg aria-hidden='true' class={parts.found()} viewBox='0 0 16 16'>
                <circle cx={8} cy={8} r={6.2} />
              </svg>
              <span class={[parts.name(), 'font-numerals text-13 font-500']}>{datum}</span>
              <span class={[parts.name(), 'caps']}>{DATA[datum].command}</span>
            </span>
          ))}
        </span>
      </span>
    )
  }
