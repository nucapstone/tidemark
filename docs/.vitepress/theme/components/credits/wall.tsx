import * as svg from '@tidemark/kit/drawing'
import { Reach, touching } from '@tidemark/kit/chrome'
import { Stack, Tabs } from '@tidemark/kit/controls'
import { tv } from 'tailwind-variants/lite'
import { type PropType, type Ref, type VNode, computed, defineComponent, mergeProps, shallowRef, useId } from 'vue'

import { HUES, type Kind } from '../../../lib/shared/data/credits.ts'
import type { Credit } from '../../../lib/shared/site/content-schemas.ts'
import { Playing } from './playing.ts'
import { BOX, POSTERS } from './posters.ts'

/**
 * How many kind badges stand in each of the wall's two rows.
 */
const ABREAST = 3
/**
 * The parts of the wall, the kind badges in two rows of three at every width,
 * each badge its poster inside a narrow ruled margin of paper over the kind's
 * name ruled in its hue and the count of its sources beside a swatch, an
 * outlined square that fills and turns onto its corner while the kind is
 * shown. A strip between the rows sets out the kind shown, each source a chip
 * of its short name and year linking to it, over the citation of the chip
 * reached, its title in italics and the work it appears in quiet in roman.
 */
const PARTS = tv({
  slots: {
    chips: 'm-0 flex list-none flex-wrap gap-8 p-0',
    cite: 'grid grid-cols-mark items-baseline gap-x-10 border-t border-rule pt-10',
    cited: 'm-0 text-14/1.5 text-pretty wrap-anywhere text-ink',
    count: 'flex items-center gap-6 caps whitespace-nowrap text-quiet',
    label: 'm-0 caps text-hue-ink',
    layer: 'grid content-start gap-10',
    name: 'min-w-0 font-title text-15/1.2 font-400 text-ink',
    named: 'flex items-end border-b-2 border-hue pb-4',
    strip: 'order-1 col-span-3 mb-14 rounded-8 bg-sunken px-18 py-14 @max-480:px-14',
    wall: 'grid grid-cols-3 gap-x-12 gap-y-0 px-22 pt-20 pb-10 @max-480:px-16 @max-480:pt-16',
    work: 'text-quiet',
    year: 'caps text-quiet tabular-nums',

    badge: [
      'group/badge row-span-3 grid w-full min-w-0 cursor-pointer grid-rows-subgrid gap-y-6 border-0',
      'bg-transparent p-0 pb-12 text-start focus-visible:outline-2 focus-visible:outline-offset-4',
      'focus-visible:outline-link'
    ],

    chip: [
      'inline-flex items-baseline gap-8 rounded-pill bg-raised px-12 py-6 font-text text-15/1.3 text-ink',
      'no-underline inset-ring-1 tinged-ink/18 duration-hover hover:ground-hue/14 focus-visible:focus-ring',
      'data-current:inset-ring-2 data-current:tinged-hue/90 motion-safe:transition'
    ],

    poster: [
      'group aspect-320/300 w-full min-w-0 bg-raised p-6 outline-2 -outline-offset-2 outline-ink',
      '*:block *:size-full'
    ],

    swatch: [
      'size-10 flex-none rounded-3 border-2 border-hue duration-hover motion-safe:transition',
      'group-data-shown/badge:scale-90 group-data-shown/badge:rotate-45 group-data-shown/badge:bg-hue'
    ]
  },

  variants: {
    second: {
      true: { badge: 'order-2' }
    }
  }
})
/**
 * The title a citation quotes, as the site renders its quotation marks.
 */
const TITLE = /&quot;(.+?)&quot;/u
/**
 * The journal or archive a citation names, as the site renders it in italics,
 * and the period that closes it.
 */
const WORK = /<em>(.+?)<\/em>(\.?)/gu
/**
 * How far the arrow keys up and down move the focus along the badges, a row.
 */
const ROWS: Readonly<Record<string, number>> = { ArrowDown: ABREAST, ArrowUp: -ABREAST }

/**
 * One kind's badge, its poster, drawn once and playing while the kind is held,
 * over its name and the count of its sources. Pressing it, or resting the
 * focus on it, picks the kind, and pointing at it shows the kind until the
 * pointer leaves.
 */
const badge = (
  drawn: string,
  kind: Kind,
  many: number,
  marks: Record<string, unknown>,
  playing: Playing,
  second: boolean,
  shown: boolean
): VNode => (
  <button {...marks} class={PARTS({ second }).badge()} data-shown={svg.flag(shown)} key={kind} style={tinted(kind)}>
    <span
      {...playing.handlers(kind)}
      aria-hidden='true'
      class={PARTS().poster()}
      data-playing={svg.flag(playing.plays(kind))}
      ref={playing.poster(kind)}
    >
      <svg innerHTML={drawn} stroke-linecap='round' stroke-linejoin='round' viewBox={BOX.join(' ')} />
    </span>
    <span class={PARTS().named()}>
      <span class={PARTS().name()}>{kind}</span>
    </span>
    <span class={PARTS().count()}>
      <span aria-hidden='true' class={PARTS().swatch()} />
      {counted(many)}
    </span>
  </button>
)

/**
 * How many sources a kind holds, in words.
 */
const counted = (many: number): string => `${many} ${many === 1 ? 'source' : 'sources'}`

/**
 * One kind's layer of the strip, its name and count over a chip linking to
 * each of its sources by short name and year, and under the chips the
 * citation of the chip a pointer or the keyboard's focus last reached, else
 * the first. A tap on a chip whose citation is not shown sets it out in place
 * of following the link, which a second tap follows, and holding the layer
 * plays the kind's poster as holding the poster does.
 */
const layer = (kind: Kind, playing: Playing, reached: Ref<string | null>, sources: readonly Credit[]): VNode => {
  const current = sources.find(({ key }) => key === reached.value) ?? sources[0]!
  return (
    <div {...playing.handlers(kind)} class={PARTS().layer()} key={kind} style={tinted(kind)}>
      <p class={PARTS().label()}>{`${kind} · ${counted(sources.length)}`}</p>
      <ul class={PARTS().chips()}>
        {sources.map(source => (
          <li class='m-0' key={source.key}>
            <a
              class={PARTS().chip()}
              data-current={svg.flag(source === current)}
              href={source.link}
              onClick={(event: MouseEvent) => {
                if (source === current || !touching(event)) return
                event.preventDefault()
                reached.value = source.key
              }}
              onFocus={(event: FocusEvent) => {
                if ((event.target as Element).matches(':focus-visible')) reached.value = source.key
              }}
              onPointerenter={(event: PointerEvent) => {
                if (event.pointerType !== 'touch') reached.value = source.key
              }}
            >
              {source.short}
              <span class={PARTS().year()}>{source.year}</span>
            </a>
          </li>
        ))}
      </ul>
      <div class={PARTS().cite()}>
        <span aria-hidden='true' class={PARTS().label()}>
          cite
        </span>
        <Stack cut shown={current.key}>
          {{ default: () => sources.map(line) }}
        </Stack>
      </div>
    </div>
  )
}

/**
 * A source's citation, as the site renders a page's words, its quoted title
 * set as a cited work without its quotation marks and the journal or archive
 * it appears in set quiet in roman.
 */
const line = ({ citation, key }: Credit): VNode => {
  const words = citation
    .replace(TITLE, '<cite>$1</cite>')
    .replaceAll(WORK, `<span class="${PARTS().work()}">$1$2</span>`)
  return <p class={PARTS().cited()} innerHTML={words} key={key} />
}

/**
 * Moves the focus up or down one row between the wall's two rows of badges;
 * horizontal arrows, Home, and End are handled by `Tabs`.
 */
function rowJump(event: KeyboardEvent): void {
  const row = ROWS[event.key]
  if (row === undefined) return
  const from = event.currentTarget as HTMLElement
  const badges = [...from.parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')]
  const to = badges[badges.indexOf(from) + row]
  if (!to) return
  event.preventDefault()
  to.focus()
}

/**
 * The hue `kind` sets on its badge and its layer of the strip.
 */
const tinted = (kind: Kind): Record<string, string> => ({ '--tm-hue': `var(--tm-${HUES[kind]}-shown)` })

/**
 * Builds the trigger attributes and pointer/focus handlers for one kind's badge.
 */
const marked = (tabs: Tabs, reach: Reach<Kind>, panel: string, kind: Kind): Record<string, unknown> =>
  mergeProps(tabs.trigger(kind), {
    'aria-controls': panel,
    onBlur: reach.release,
    onFocus: () => {
      reach.picked.value = kind
    },
    onKeydown: rowJump,
    onPointerenter: () => {
      reach.hold(kind)
    },
    onPointerleave: reach.release
  })

/**
 * Connects the tab machine to the wall's active kind and panel id.
 */
const tabControl = (reach: Reach<Kind>, panel: string): Tabs =>
  new Tabs(
    computed({
      get: () => reach.picked.value,
      set: value => {
        if (value) reach.picked.value = value as Kind
      }
    }),
    { ids: { content: () => panel }, label: 'Data kinds', loopFocus: false }
  )

/**
 * The kinds of data as a wall of badges, each poster drawn in one family, a
 * fine ink line on paper inside a narrow ruled margin. The strip between the
 * badges' two rows sets out the sources of the kind a reader presses, points
 * at, or rests the focus on, every kind's layer standing in one cell so
 * neither row moves. Holding a poster plays its motion for the length of the
 * hold, from rest back to rest.
 */
export const Wall = defineComponent({
  name: 'Wall',

  props: {
    kinds: { required: true, type: Array as PropType<readonly Kind[]> },
    sources: { required: true, type: Array as PropType<readonly Credit[]> }
  },

  setup(props) {
    const drawn = Object.fromEntries(props.kinds.map(kind => [kind, POSTERS[kind]()]))
    const grouped = Map.groupBy(props.sources, ({ kind }) => kind)
    const listed = (kind: Kind): readonly Credit[] => grouped.get(kind) ?? []
    const reach = new Reach(shallowRef(props.kinds[0]!))
    const playing = new Playing()
    const panel = useId()
    const reached = shallowRef<string | null>(null)
    const tabs = tabControl(reach, panel)
    const kept = (): void => {
      reach.hold(reach.shown.value)
    }
    return () => {
      const shown = reach.shown.value
      return (
        <div {...tabs.root} class={PARTS().wall()}>
          <div {...tabs.list} class='contents'>
            {props.kinds.map((kind, at) =>
              badge(
                drawn[kind]!,
                kind,
                listed(kind).length,
                marked(tabs, reach, panel, kind),
                playing,
                at >= ABREAST,
                kind === shown
              )
            )}
          </div>
          <div
            class={PARTS().strip()}
            data-strip=''
            id={panel}
            onFocusin={kept}
            onFocusout={reach.release}
            onPointerenter={kept}
            onPointerleave={reach.release}
            role='tabpanel'
          >
            <Stack shown={shown}>
              {{ default: () => props.kinds.map(kind => layer(kind, playing, reached, listed(kind))) }}
            </Stack>
          </div>
        </div>
      )
    }
  }
})
