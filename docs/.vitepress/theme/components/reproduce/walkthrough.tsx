import { Choice }                     from '@tidemark/kit/controls'
import { tv }                         from 'tailwind-variants/lite'
import { type DefaultTheme, useData } from 'vitepress'
import { type PropType, type VNode, computed, defineComponent, ref, useId } from 'vue'

import { Fold }                        from '../../../lib/shared/reproduce/fold.ts'
import type { Replayable }             from '../../../lib/shared/sandbox/schemas.ts'
import { type Picked, Releases, Rose } from './parts.tsx'
import type { Widgets }                from './previews.tsx'
import { Step }                        from './step.tsx'
import { LEGS }                        from './steps.tsx'

/**
 * The pieces of the chart the steps stand on: the frame, ticked along its
 * inner rule, the cartouche titling it beside the release picker with the
 * section in small capitals over the walkthrough's name in the display face,
 * and the line of soundings each step's buoy sits on.
 */
const CHART = tv({
  slots: {
    cartouche : 'relative z-1 ml-48 border-3 border-double border-grid p-16 dark:border-ground '
              + 'bg-page @min-600:ml-52 @min-1000:grid @min-1000:grid-cols-compact '
              + '@min-1000:items-end @min-1000:gap-x-40 @min-1000:px-32 @min-1000:py-24',
    chart     : 'chart-ticks m-12 grid grid-cols-1 gap-14 border border-grid py-20 pr-12 pl-8 '
              + '@min-600:m-24 @min-600:gap-16 @min-600:py-24 @min-600:pr-20 dark:border-ground '
              + '@min-600:pl-16 @min-1000:pt-36 @min-1000:pr-36 @min-1000:pb-32 @min-1000:pl-24',
    folds     : 'relative m-0 grid list-none gap-12 p-0 *:m-0 '
              + 'before:absolute before:inset-y-24 before:left-24 before:w-2 before:-translate-x-1/2 '
              + 'before:bg-toronto-shown @min-600:before:left-26',
    lede      : 'm-0 text-17 text-quiet',
    section   : 'm-0 caps leading-1.5 text-quiet',
    side      : 'mt-14 flex flex-col items-start gap-12 @min-600:flex-row @min-600:flex-wrap '
              + '@min-600:items-center '
              + '@min-600:gap-x-24 @min-1000:m-0 @min-1000:pt-64',
    title     : 'mt-4 mb-8 font-title text-32/1.15 font-400 text-ink @min-1000:text-46/1.15',
    walk      : '@container grid ground-toronto-shown/8',
    words     : 'before:float-right before:h-48 before:w-64'
  }
})
/**
 * The Reproduce overview's walkthrough, from an empty machine to a replayed
 * release: a chart titled with the page's section and the walkthrough's name,
 * which stand in for the page's title and the section's heading, beside the
 * picker of the releases a replay can rebuild, as GitHub listed them when the
 * site was built, over one step open at a time, the first every machine runs
 * open at the start. The section's own words stay out of sight, beneath it,
 * for the site's search.
 */
export const Walkthrough = defineComponent({
  name: 'ReproduceWalkthrough',

  props: {
    title   : { required: true, type: String },
    widgets : { required: true, type: Object as PropType<Widgets> }
  },

  setup(props, { slots }) {
    const { page, theme } = useData<DefaultTheme.Config & { replayable: readonly Replayable[] }>()
    const replayable      = theme.value.replayable
    const tag             = ref(replayable[0]!.tag)
    const picked          = {
      choice  : new Choice(tag, replayable.map(release => release.tag)),
      release : computed(() => replayable.find(release => release.tag === tag.value)!),
      tag
    } satisfies Picked
    const fold            = new Fold(LEGS.length, 1)
    const id              = useId()
    return (): VNode => {
      const chart = CHART()
      const legs  = LEGS.map((leg, n) => Object.assign(leg(tag.value), { n }))
      return (
        <section class={chart.walk()}>
          <div class={chart.chart()}>
            <header class={chart.cartouche()}>
              <Rose />
              <div class={chart.words()}>
                <hgroup>
                  <p class={chart.section()}>{page.value.title}</p>
                  <h1 class={chart.title()}>{props.title}</h1>
                </hgroup>
                <p class={chart.lede()}>
                  From an empty machine to a replayed release, down one line of soundings.
                </p>
              </div>
              <div class={chart.side()}><Releases picked={picked} replayable={replayable} /></div>
            </header>
            <ol class={chart.folds()}>
              {legs.map(leg => (
                <Step
                  fold={fold} id={id} key={leg.n} leg={leg} legs={legs}
                  picked={picked} widgets={props.widgets}
                />
              ))}
            </ol>
          </div>
          <div hidden>{slots.default?.()}</div>
        </section>
      )
    }
  }
})
