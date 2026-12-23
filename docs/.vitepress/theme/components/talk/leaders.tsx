import * as svg from '@tidemark/kit/drawing'
import { useEventListener, useMediaQuery, useMutationObserver, useResizeObserver } from '@vueuse/core'
import { type PropType, type VNode, computed, defineComponent, ref, shallowRef, watch } from 'vue'

import { cueOf } from './captions.tsx'
import type { Playback } from './playback.ts'
import { CHAPTERS } from './stops.ts'

/** How the slide names the row each fact stands on. */
const FACT_ROWS: Readonly<Record<string, string>> = {
  '12 NOAA · constant offset': 'FAN',
  'Caught datum steps': 'RAY',
  'Fan et al. · U.S. East Coast': 'FAN',
  'Hay et al. · Australia': 'HAY',
  'Ray et al. · altimetry': 'RAY',
  'Set gauge level from orbit': 'OURS',
  '~1 cm avg · 3.3 cm spread': 'HAY'
}

/** Where a row ends on the slide, and the two corridors a leader turns in, as shares of its width. */
const ACROSS = { end: 610 / 640, inner: 620 / 640, outer: 633 / 640 }

/** How far a leader of two on one row ends from the row's middle, as a share of the slide's height. */
const APART = 7 / 360

interface Leader {
  readonly d: string
  readonly ends: readonly (readonly [number, number])[]
  readonly kind: string
  readonly label: string
}

/** Whether a change to the page can move a row or a card that a leader joins. */
function moves({ target }: MutationRecord): boolean {
  const at = target instanceof Element ? target : target.parentElement
  return Boolean(at?.closest('.tk-entry-who, .tm-talk-facts') ?? at?.querySelector('.tk-entry-who, .tm-talk-card'))
}

/** `value` at one decimal place, as a path writes it. */
const tenth = (value: number): number => Number(svg.fixed(value, 1))

/**
 * A leader from each card in `host` to the row its fact names on the slide
 * there: across from the card, up or down a corridor, and along to the row.
 */
function leadersIn(host: HTMLElement, facts: ReturnType<typeof cueOf>['facts']): Leader[] {
  if (!facts.some(fact => FACT_ROWS[fact.value])) return []
  const slide = host.querySelector('.tm-talk-frame')?.getBoundingClientRect()
  if (!slide?.width) return []
  const names = [...host.querySelectorAll('.tm-talk-frame .tk-entry-who')]
  const cards = [...host.querySelectorAll('.tm-talk-facts > .tm-talk-card')]
  const box = host.getBoundingClientRect()
  return facts.flatMap((fact, index) => {
    const row = FACT_ROWS[fact.value]
    const name = names.find(each => row && each.textContent.trim().toUpperCase().startsWith(row))
    const card = cards[index]?.getBoundingClientRect()
    if (!name || !card) return []
    const line = name.getBoundingClientRect()
    const shared = facts.filter(each => FACT_ROWS[each.value] === row).length > 1
    const outer = shared && index === 0
    const lane = outer ? 'outer' : 'inner'
    const offset = shared ? (outer ? -APART : APART) * slide.height : 0
    const start = [tenth(card.left - box.left), tenth(card.top + card.height / 2 - box.top)] as const
    const turn = tenth(slide.left - box.left + slide.width * ACROSS[lane])
    const end = [
      tenth(slide.left - box.left + slide.width * ACROSS.end),
      tenth(line.top + line.height / 2 - box.top + offset)
    ] as const
    const d = `M${start[0]} ${start[1]}H${turn}V${end[1]}H${end[0]}`
    return [{ d, ends: [start, end], kind: fact.kind, label: fact.label }]
  })
}

/**
 * Dotted leaders from the beat's fact cards to their rows on the slide, drawn
 * from 80rem up, where the cards stand beside it.
 */
export const FactLeaders = defineComponent({
  name: 'FactLeaders',
  props: { playback: { required: true, type: Object as PropType<Playback> } },
  setup({ playback }) {
    const drawing = ref<SVGSVGElement>()
    const host = computed(() => drawing.value?.parentElement)
    const wide = useMediaQuery('(width >= 80rem)')
    const leaders = shallowRef<readonly Leader[]>([])
    const lit = shallowRef<readonly boolean[]>([])
    const facts = computed(() => cueOf(CHAPTERS[playback.shown.value.slide]!, playback.shown.value.beat).facts)
    const light = (): void => {
      const cards = [...(host.value?.querySelectorAll('.tm-talk-facts > .tm-talk-card') ?? [])]
      const next = cards.map(card => card.matches(':hover, :focus-within'))
      if (String(next) !== String(lit.value)) lit.value = next
    }
    const measure = (): void => {
      const next = wide.value && host.value ? leadersIn(host.value, facts.value) : []
      if (JSON.stringify(next) !== JSON.stringify(leaders.value)) leaders.value = next
      light()
    }
    // The slide draws outside this component, so a change to a row or a card reads them again.
    useMutationObserver(
      host,
      records => {
        // A beat whose facts name no row draws no leader, so its records go unread.
        if (wide.value && facts.value.some(fact => FACT_ROWS[fact.value]) && records.some(moves)) measure()
      },
      { attributes: true, characterData: true, childList: true, subtree: true }
    )
    useResizeObserver(host, measure)
    useEventListener(host, ['animationend', 'transitionend'], measure)
    useEventListener(host, ['focusin', 'focusout', 'mouseout', 'mouseover'], light)
    watch([facts, wide], measure, { flush: 'post' })
    return (): VNode => (
      <svg aria-hidden='true' class='tm-talk-leaders' ref={drawing}>
        {leaders.value.map((each, place) => (
          <g
            class={['tm-talk-leader', `tm-talk-fk-${each.kind}`]}
            data-lit={lit.value[place] ? '' : undefined}
            key={each.label}
          >
            <path d={each.d} />
            {each.ends.map(([x, y]) => (
              <circle cx={x} cy={y} key={`${x} ${y}`} r='2.5' />
            ))}
          </g>
        ))}
      </svg>
    )
  }
})
